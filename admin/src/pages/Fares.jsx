import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import Modal from '../components/Modal';
import PageState from '../components/PageState';

const emptyRateForm = {
  routeId: '',
  firstKm: '10',
  firstFare: '27',
  succeedingPerKm: '2.7',
  adminPassword: '',
};
const DISCOUNT_TYPES = ['Senior', 'PWD', 'Student'];

function parseStopLabel(stop) {
  const match = String(stop || '').match(/^(\d+(?:\.\d+)?)\s*km(?:\s*\((.+)\))?$/i);
  if (!match) return { km: null, name: stop, short: stop };
  return {
    km: match[1],
    name: match[2] || null,
    short: match[2] || `${match[1]} km`,
  };
}

function formatFare(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return n.toFixed(2);
}

export default function Fares() {
  const [fares, setFares] = useState([]);
  const [discountedFares, setDiscountedFares] = useState([]);
  const [discountType, setDiscountType] = useState('Senior');
  const [discountSettings, setDiscountSettings] = useState(
    DISCOUNT_TYPES.map((type) => ({ discountType: type, percent: 20 })),
  );
  const [showRateModal, setShowRateModal] = useState(false);
  const [rateDraft, setRateDraft] = useState({ Senior: 20, PWD: 20, Student: 20 });
  const [ratePassword, setRatePassword] = useState('');
  const [showRatePassword, setShowRatePassword] = useState(false);
  const [rateError, setRateError] = useState('');
  const [savingRates, setSavingRates] = useState(false);
  const [routes, setRoutes] = useState([]);
  const [selectedRouteId, setSelectedRouteId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [rateForm, setRateForm] = useState(emptyRateForm);
  const [showForm, setShowForm] = useState(false);
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [formError, setFormError] = useState('');
  const [editingFare, setEditingFare] = useState(null);
  const [editView, setEditView] = useState('details');
  const [editAdminPassword, setEditAdminPassword] = useState('');
  const [showEditAdminPassword, setShowEditAdminPassword] = useState(false);
  const [editError, setEditError] = useState('');
  const [deletingFare, setDeletingFare] = useState(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [activeCell, setActiveCell] = useState(null);
  const popoverRef = useRef(null);

  const stopsForRoute = (routeId, routeRows = routes) =>
    routeRows.find((r) => r.id === routeId)?.stops || [];

  const buildRateForm = (routeRows, routeId, prev = emptyRateForm) => {
    const id = routeId || prev.routeId || routeRows[0]?.id || '';
    const route = routeRows.find((r) => r.id === id);
    const settings = route?.fareSettings;
    return {
      ...emptyRateForm,
      routeId: id,
      firstKm: settings ? String(settings.firstKm) : prev.firstKm || '10',
      firstFare: settings ? String(settings.firstFare) : prev.firstFare || '27',
      succeedingPerKm: settings
        ? String(settings.succeedingPerKm)
        : prev.succeedingPerKm || '2.7',
      adminPassword: '',
    };
  };

  const load = async () => {
    setLoading(true);
    try {
      const [fareRows, discountedRows, routeRows, settingsRows] = await Promise.all([
        api.fares.list(),
        api.discountedFares.list(),
        api.routes.list(),
        api.discountSettings.list(),
      ]);
      setFares(fareRows);
      setDiscountedFares(discountedRows);
      setRoutes(routeRows);
      setDiscountSettings(settingsRows);
      setSelectedRouteId((prev) => prev || routeRows[0]?.id || '');
      setRateForm((prev) => buildRateForm(routeRows, prev.routeId || routeRows[0]?.id, prev));
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const openRateModal = () => {
    const draft = { Senior: 20, PWD: 20, Student: 20 };
    for (const row of discountSettings) {
      draft[row.discountType] = row.percent;
    }
    setRateDraft(draft);
    setRatePassword('');
    setShowRatePassword(false);
    setRateError('');
    setShowRateModal(true);
  };

  const closeRateModal = () => {
    if (savingRates) return;
    setShowRateModal(false);
    setRatePassword('');
    setShowRatePassword(false);
    setRateError('');
  };

  const saveDiscountRates = async (e) => {
    e.preventDefault();
    setSavingRates(true);
    setRateError('');
    try {
      const result = await api.discountSettings.update({
        rates: rateDraft,
        adminPassword: ratePassword,
      });
      setDiscountSettings(result.settings);
      setDiscountedFares(result.discountedFares);
      setShowRateModal(false);
      setRatePassword('');
      setError(null);
    } catch (err) {
      setRateError(err.message || 'Could not update discount rates');
    } finally {
      setSavingRates(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    const refreshRoutesQuietly = () => {
      api.routes
        .list()
        .then((routeRows) => {
          setRoutes(routeRows);
          setSelectedRouteId((prev) =>
            routeRows.some((r) => r.id === prev) ? prev : routeRows[0]?.id || '',
          );
          setRateForm((prev) =>
            buildRateForm(routeRows, prev.routeId || routeRows[0]?.id || '', prev),
          );
        })
        .catch(() => {});
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshRoutesQuietly();
    };

    window.addEventListener('focus', refreshRoutesQuietly);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', refreshRoutesQuietly);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    if (!activeCell) return undefined;
    const onPointerDown = (event) => {
      if (popoverRef.current?.contains(event.target)) return;
      if (event.target.closest?.('.fare-matrix-cell--active')) return;
      setActiveCell(null);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setActiveCell(null);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [activeCell]);

  const matrixStops = useMemo(
    () => stopsForRoute(selectedRouteId),
    [routes, selectedRouteId],
  );
  const rowStops = useMemo(() => [...matrixStops].reverse(), [matrixStops]);
  const selectedRoute = useMemo(
    () => routes.find((route) => route.id === selectedRouteId) || null,
    [routes, selectedRouteId],
  );

  const fareLookup = useMemo(() => {
    const map = new Map();
    for (const fare of fares) {
      if (selectedRouteId && fare.routeId !== selectedRouteId) continue;
      map.set(`${fare.from}||${fare.to}`, fare);
      map.set(`${fare.to}||${fare.from}`, fare);
    }
    return map;
  }, [fares, selectedRouteId]);

  const discountedFareLookup = useMemo(() => {
    const map = new Map();
    for (const fare of discountedFares) {
      if (selectedRouteId && fare.routeId !== selectedRouteId) continue;
      if (fare.discountType !== discountType) continue;
      map.set(`${fare.from}||${fare.to}`, fare);
      map.set(`${fare.to}||${fare.from}`, fare);
    }
    return map;
  }, [discountedFares, selectedRouteId, discountType]);

  const stopIndex = useMemo(() => {
    const map = new Map();
    matrixStops.forEach((stop, index) => map.set(stop, index));
    return map;
  }, [matrixStops]);

  const openEditFareRates = () => {
    if (showForm) {
      setShowForm(false);
      setShowAdminPassword(false);
      setFormError('');
      return;
    }

    setRateForm(buildRateForm(routes, selectedRouteId));
    setShowAdminPassword(false);
    setFormError('');
    setShowForm(true);
    setActiveCell(null);

    api.routes
      .list()
      .then((routeRows) => {
        setRoutes(routeRows);
        setRateForm((prev) => buildRateForm(routeRows, prev.routeId || selectedRouteId, prev));
      })
      .catch(() => {});
  };

  const mergeDiscountedFares = (synced = [], previousSegment = null) => {
    setDiscountedFares((prev) => {
      let next = prev;
      if (previousSegment) {
        next = next.filter(
          (item) =>
            !(
              item.routeId === previousSegment.routeId &&
              item.from === previousSegment.from &&
              item.to === previousSegment.to
            ),
        );
      }
      if (!synced.length) return next;
      const replacements = new Map(
        synced.map((item) => [`${item.routeId}|${item.discountType}|${item.from}|${item.to}`, item]),
      );
      const kept = next.filter(
        (item) => !replacements.has(`${item.routeId}|${item.discountType}|${item.from}|${item.to}`),
      );
      return [...kept, ...synced];
    });
  };

  const saveFareRates = async (e) => {
    e.preventDefault();
    if (!rateForm.routeId) {
      setFormError('Select a route');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const result = await api.routes.updateFareSettings(rateForm.routeId, {
        firstKm: Number(rateForm.firstKm),
        firstFare: Number(rateForm.firstFare),
        succeedingPerKm: Number(rateForm.succeedingPerKm),
        adminPassword: rateForm.adminPassword,
      });
      if (result?.route) {
        setRoutes((prev) =>
          prev.map((route) => (route.id === result.route.id ? result.route : route)),
        );
      }
      if (Array.isArray(result?.fares)) {
        setFares((prev) => {
          const others = prev.filter((fare) => fare.routeId !== rateForm.routeId);
          return [...others, ...result.fares];
        });
      }
      const discountedRows = await api.discountedFares.list();
      setDiscountedFares(discountedRows);
      setSelectedRouteId(rateForm.routeId);
      setShowAdminPassword(false);
      setShowForm(false);
      setRateForm((prev) => ({ ...prev, adminPassword: '' }));
      setError(null);
    } catch (err) {
      setFormError(err.message || 'Could not save fare settings');
    } finally {
      setSaving(false);
    }
  };

  const closeEdit = (force = false) => {
    if (saving && !force) return;
    setEditingFare(null);
    setEditView('details');
    setEditAdminPassword('');
    setShowEditAdminPassword(false);
    setEditError('');
  };

  const openSaveConfirm = (e) => {
    e.preventDefault();
    setEditView('confirm-save');
    setEditAdminPassword('');
    setShowEditAdminPassword(false);
    setEditError('');
  };

  const backToEditDetails = () => {
    if (saving) return;
    setEditView('details');
    setEditAdminPassword('');
    setShowEditAdminPassword(false);
    setEditError('');
  };

  const saveFare = async (e) => {
    e.preventDefault();
    setSaving(true);
    setEditError('');
    try {
      const payload = {
        routeId: editingFare.routeId,
        from: editingFare.from,
        to: editingFare.to,
        fare: Number(editingFare.fare),
        adminPassword: editAdminPassword,
      };
      if (editingFare.kind === 'discounted') {
        const updated = await api.discountedFares.update(editingFare.id, {
          ...payload,
          discountType: editingFare.discountType,
        });
        setDiscountedFares((prev) =>
          prev.map((fare) => (fare.id === updated.id ? updated : fare)),
        );
      } else {
        const updated = await api.fares.update(editingFare.id, payload);
        const { discountedFares: syncedDiscounted = [], ...updatedFare } = updated;
        setFares((prev) => prev.map((fare) => (fare.id === updatedFare.id ? updatedFare : fare)));
        mergeDiscountedFares(syncedDiscounted, {
          routeId: editingFare.routeId,
          from: editingFare.from,
          to: editingFare.to,
        });
      }
      setActiveCell(null);
      setError(null);
      setSaving(false);
      closeEdit(true);
      return;
    } catch (err) {
      setEditError(err.message || 'Could not save fare');
    } finally {
      setSaving(false);
    }
  };

  const openDelete = (fare) => {
    setDeletingFare(fare);
    setDeletePassword('');
    setShowDeletePassword(false);
    setDeleteError('');
    setActiveCell(null);
  };

  const closeDelete = () => {
    if (deleting) return;
    setDeletingFare(null);
    setDeletePassword('');
    setShowDeletePassword(false);
    setDeleteError('');
  };

  const confirmDeleteFare = async (e) => {
    e.preventDefault();
    if (!deletingFare) return;
    setDeleting(true);
    setDeleteError('');
    try {
      if (deletingFare.kind === 'discounted') {
        await api.discountedFares.remove(deletingFare.id, deletePassword);
        setDiscountedFares((prev) => prev.filter((item) => item.id !== deletingFare.id));
      } else {
        await api.fares.remove(deletingFare.id, deletePassword);
        setFares((prev) => prev.filter((item) => item.id !== deletingFare.id));
        mergeDiscountedFares([], {
          routeId: deletingFare.routeId,
          from: deletingFare.from,
          to: deletingFare.to,
        });
      }
      if (editingFare?.id === deletingFare.id && editingFare?.kind === deletingFare.kind) {
        setEditingFare(null);
      }
      setDeletingFare(null);
      setDeletePassword('');
      setError(null);
    } catch (err) {
      setDeleteError(err.message || 'Could not delete fare');
    } finally {
      setDeleting(false);
    }
  };

  const onFareCellClick = (event, fare, fromStop, toStop, kind = 'regular') => {
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    const popoverWidth = 240;
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - popoverWidth - 8);
    const top = rect.bottom + 6;
    setActiveCell({
      fare: { ...fare, kind },
      fromStop,
      toStop,
      kind,
      top,
      left,
    });
  };

  const renderMatrix = (lookup, kind) => {
    if (matrixStops.length < 2) {
      return (
        <p className="fare-matrix-empty">Add at least two stops on this route to build a fare matrix.</p>
      );
    }
    return (
      <div className="fare-matrix-scroll">
        <table className="fare-matrix">
          <thead>
            <tr>
              <th className="fare-matrix-corner">
                <span>km</span>
              </th>
              {matrixStops.map((stop) => {
                const parsed = parseStopLabel(stop);
                return (
                  <th key={`${kind}-col-${stop}`} title={stop}>
                    <span className="fare-matrix-stop-name">{parsed.name || parsed.short}</span>
                    {parsed.km != null && <span className="fare-matrix-stop-km">{parsed.km}</span>}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rowStops.map((toStop) => {
              const rowParsed = parseStopLabel(toStop);
              const toIndex = stopIndex.get(toStop);
              return (
                <tr key={`${kind}-row-${toStop}`}>
                  <th title={toStop}>
                    <span className="fare-matrix-stop-name">{rowParsed.name || rowParsed.short}</span>
                    {rowParsed.km != null && <span className="fare-matrix-stop-km">{rowParsed.km}</span>}
                  </th>
                  {matrixStops.map((fromStop) => {
                    const fromIndex = stopIndex.get(fromStop);
                    const canHaveFare = fromIndex < toIndex;
                    const fare = canHaveFare ? lookup.get(`${fromStop}||${toStop}`) : null;
                    const isActive =
                      kind === 'regular' &&
                      activeCell?.kind === kind &&
                      activeCell?.fare?.id === fare?.id;
                    const readOnly = kind === 'discounted';

                    if (!canHaveFare) {
                      return (
                        <td key={`${kind}-${fromStop}-${toStop}`} className="fare-matrix-empty-cell">
                          —
                        </td>
                      );
                    }

                    if (!fare) {
                      return (
                        <td key={`${kind}-${fromStop}-${toStop}`} className="fare-matrix-missing-cell">
                          ·
                        </td>
                      );
                    }

                    return (
                      <td key={`${kind}-${fromStop}-${toStop}`} className="fare-matrix-value-cell">
                        {readOnly ? (
                          <span className="fare-matrix-cell fare-matrix-cell--readonly">
                            {formatFare(fare.fare)}
                          </span>
                        ) : (
                          <button
                            type="button"
                            className={`fare-matrix-cell${isActive ? ' fare-matrix-cell--active' : ''}`}
                            onClick={(event) => onFareCellClick(event, fare, fromStop, toStop, kind)}
                            aria-label={`Fare from ${fromStop} to ${toStop}: ${formatFare(fare.fare)}`}
                          >
                            {formatFare(fare.fare)}
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div>
      <div className="page-header fare-page-header">
        <h2>Fares</h2>
        <button type="button" className="btn-secondary" onClick={openRateModal}>
          Change discount rates
        </button>
      </div>
      {!loading && error && <div className="page-state error" style={{ marginBottom: '1rem' }}>{error}</div>}
      <PageState loading={loading} error={loading ? error : null}>
        <div className="card">
          <div className="fare-matrix-toolbar">
            <div>
              <h3>Regular Fare</h3>
              {selectedRoute?.fareSettings ? (
                <p className="fare-matrix-subtitle">
                  First {selectedRoute.fareSettings.firstKm} km = ₱
                  {Number(selectedRoute.fareSettings.firstFare).toFixed(2)} · Succeeding km = +₱
                  {Number(selectedRoute.fareSettings.succeedingPerKm).toFixed(2)} / km
                </p>
              ) : (
                <p className="fare-matrix-subtitle">
                  Set the per-route fare rule with Edit Fare to auto-fill this matrix.
                </p>
              )}
            </div>
            <div className="fare-matrix-toolbar-actions">
              {routes.length > 1 && (
                <select
                  className="fare-route-select"
                  value={selectedRouteId}
                  onChange={(e) => {
                    setSelectedRouteId(e.target.value);
                    setActiveCell(null);
                    setRateForm((prev) => buildRateForm(routes, e.target.value, prev));
                  }}
                >
                  {routes.map((route) => (
                    <option key={route.id} value={route.id}>
                      {route.name}
                    </option>
                  ))}
                </select>
              )}
              <button type="button" className="btn-primary" onClick={openEditFareRates}>
                {showForm ? 'Cancel' : 'Edit Fare'}
              </button>
            </div>
          </div>

          {showForm && (
            <form
              onSubmit={saveFareRates}
              style={{ marginBottom: '1.5rem', padding: '1rem', background: 'var(--gray-50)', borderRadius: '10px' }}
            >
              <div className="form-grid">
                <div className="form-group">
                  <label>Route</label>
                  <select
                    value={rateForm.routeId}
                    onChange={(e) =>
                      setRateForm((prev) => buildRateForm(routes, e.target.value, prev))
                    }
                    required
                  >
                    {routes.map((route) => (
                      <option key={route.id} value={route.id}>
                        {route.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label>First kilometers</label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={rateForm.firstKm}
                    onChange={(e) => setRateForm({ ...rateForm, firstKm: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Fare for first kilometers (₱)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={rateForm.firstFare}
                    onChange={(e) => setRateForm({ ...rateForm, firstFare: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Additional fare per succeeding km (₱)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={rateForm.succeedingPerKm}
                    onChange={(e) =>
                      setRateForm({ ...rateForm, succeedingPerKm: e.target.value })
                    }
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Admin Password</label>
                  <div className="password-field">
                    <input
                      type={showAdminPassword ? 'text' : 'password'}
                      value={rateForm.adminPassword}
                      onChange={(e) =>
                        setRateForm({ ...rateForm, adminPassword: e.target.value })
                      }
                      required
                    />
                    <button
                      type="button"
                      className="password-toggle"
                      onClick={() => setShowAdminPassword((prev) => !prev)}
                      aria-label={showAdminPassword ? 'Hide password' : 'Show password'}
                    >
                      <i className={`fa-solid ${showAdminPassword ? 'fa-eye-slash' : 'fa-eye'}`} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
              <p className="fare-matrix-subtitle" style={{ marginTop: '0.75rem' }}>
                Saving recomputes all formula fares for this route. Cells you edited manually stay as
                overrides.
              </p>
              {formError && <p className="login-error" style={{ marginTop: '0.75rem' }}>{formError}</p>}
              <button type="submit" className="btn-secondary" style={{ marginTop: '1rem' }} disabled={saving}>
                {saving ? 'Saving…' : 'Save & Compute Fares'}
              </button>
            </form>
          )}

          {renderMatrix(fareLookup, 'regular')}
        </div>

        <div className="card" style={{ marginTop: '1rem' }}>
          <div className="fare-matrix-toolbar">
            <div>
              <h3>Discounted Fare</h3>
            </div>
            <div className="fare-matrix-toolbar-actions">
              <select
                className="fare-route-select"
                value={discountType}
                onChange={(e) => {
                  setDiscountType(e.target.value);
                  setActiveCell(null);
                }}
              >
                {DISCOUNT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {renderMatrix(discountedFareLookup, 'discounted')}
        </div>
      </PageState>

      {activeCell && (
        <div
          ref={popoverRef}
          className="fare-cell-popover"
          style={{ top: activeCell.top, left: activeCell.left }}
          role="menu"
        >
          <div className="fare-cell-popover-meta">
            <strong>{activeCell.fromStop}</strong>
            <span>→</span>
            <strong>{activeCell.toStop}</strong>
            <span className="fare-cell-popover-amount">₱{formatFare(activeCell.fare.fare)}</span>
          </div>
          <div className="fare-cell-popover-actions">
            <button
              type="button"
              className="icon-btn"
              aria-label="Edit fare"
              onClick={() => {
                setEditingFare({ ...activeCell.fare, kind: activeCell.kind });
                setEditView('details');
                setEditAdminPassword('');
                setShowEditAdminPassword(false);
                setEditError('');
                setActiveCell(null);
              }}
            >
              <i className="fa-solid fa-pencil" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn icon-btn-danger"
              aria-label="Delete fare"
              onClick={() => openDelete({ ...activeCell.fare, kind: activeCell.kind })}
            >
              <i className="fa-solid fa-trash-can" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {editingFare && editView === 'details' && (
        <Modal
          title={editingFare.kind === 'discounted' ? `Edit ${editingFare.discountType} Fare` : 'Edit Fare'}
          onClose={closeEdit}
        >
          <form className="modal-form" onSubmit={openSaveConfirm}>
            {editingFare.kind === 'discounted' && (
              <div className="form-group">
                <label>Discount Type</label>
                <input value={editingFare.discountType} readOnly />
              </div>
            )}
            <div className="form-group">
              <label>From</label>
              <input value={editingFare.from} readOnly />
            </div>
            <div className="form-group">
              <label>To</label>
              <input value={editingFare.to} readOnly />
            </div>
            <div className="form-group">
              <label>Fare (₱)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={editingFare.fare}
                onChange={(e) => setEditingFare({ ...editingFare, fare: e.target.value })}
                required
                autoFocus
              />
            </div>
            {editError && <p className="login-error">{editError}</p>}
            <div className="modal-actions">
              <button type="button" className="btn-ghost" onClick={closeEdit} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
                Save Changes
              </button>
            </div>
          </form>
        </Modal>
      )}

      {editingFare && editView === 'confirm-save' && (
        <Modal
          title={
            <span className="modal-title-with-back">
              <button type="button" className="modal-back-btn" onClick={backToEditDetails} aria-label="Go back">
                <i className="fa-solid fa-arrow-left" aria-hidden="true" />
              </button>
              Confirm Changes
            </span>
          }
          onClose={closeEdit}
        >
          <form className="modal-form" onSubmit={saveFare}>
            <p className="confirm-copy">Enter the admin password to save changes to this fare.</p>
            <div className="form-group">
              <label>Admin Password</label>
              <div className="password-field">
                <input
                  type={showEditAdminPassword ? 'text' : 'password'}
                  value={editAdminPassword}
                  onChange={(e) => {
                    setEditAdminPassword(e.target.value);
                    setEditError('');
                  }}
                  required
                  autoComplete="current-password"
                  autoFocus
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowEditAdminPassword((prev) => !prev)}
                  aria-label={showEditAdminPassword ? 'Hide password' : 'Show password'}
                >
                  <i className={`fa-solid ${showEditAdminPassword ? 'fa-eye-slash' : 'fa-eye'}`} aria-hidden="true" />
                </button>
              </div>
            </div>
            {editError && <p className="login-error">{editError}</p>}
            <div className="modal-actions">
              <button type="button" className="btn-ghost" onClick={backToEditDetails} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? 'Saving…' : 'Confirm Save'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {deletingFare && (
        <Modal title="Delete Fare" onClose={closeDelete}>
          <form className="modal-form" onSubmit={confirmDeleteFare}>
            <p className="confirm-copy">
              Delete fare from <strong>{deletingFare.from}</strong> to <strong>{deletingFare.to}</strong>? Enter the admin password to confirm.
            </p>
            <div className="form-group">
              <label htmlFor="delete-fare-password">Password</label>
              <div className="password-field">
                <input
                  id="delete-fare-password"
                  type={showDeletePassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowDeletePassword((prev) => !prev)}
                  aria-label={showDeletePassword ? 'Hide password' : 'Show password'}
                >
                  <i className={`fa-solid ${showDeletePassword ? 'fa-eye-slash' : 'fa-eye'}`} aria-hidden="true" />
                </button>
              </div>
            </div>
            {deleteError && <p className="login-error">{deleteError}</p>}
            <div className="modal-actions">
              <button type="button" className="btn-ghost" onClick={closeDelete} disabled={deleting}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={deleting}>
                {deleting ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {showRateModal && (
        <Modal title="Discount Rates" onClose={closeRateModal}>
          <form className="modal-form" onSubmit={saveDiscountRates}>
            <div className="form-grid">
              {DISCOUNT_TYPES.map((type) => (
                <div className="form-group" key={type}>
                  <label>{type} (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={rateDraft[type]}
                    onChange={(e) => {
                      setRateDraft((prev) => ({ ...prev, [type]: e.target.value }));
                      setRateError('');
                    }}
                    required
                  />
                </div>
              ))}
            </div>
            <div className="form-group">
              <label>Admin Password</label>
              <div className="password-field">
                <input
                  type={showRatePassword ? 'text' : 'password'}
                  value={ratePassword}
                  onChange={(e) => {
                    setRatePassword(e.target.value);
                    setRateError('');
                  }}
                  required
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowRatePassword((prev) => !prev)}
                  aria-label={showRatePassword ? 'Hide password' : 'Show password'}
                >
                  <i className={`fa-solid ${showRatePassword ? 'fa-eye-slash' : 'fa-eye'}`} aria-hidden="true" />
                </button>
              </div>
            </div>
            {rateError && <p className="login-error">{rateError}</p>}
            <div className="modal-actions">
              <button type="button" className="btn-ghost" onClick={closeRateModal} disabled={savingRates}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={savingRates}>
                {savingRates ? 'Applying…' : 'Apply'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
