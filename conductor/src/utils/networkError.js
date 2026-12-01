export function isNetworkFailure(err) {
  const msg = String(err?.message || err || '');
  return /network request failed|failed to fetch|fetch failed|unknownhost|unable to resolve|no address associated|internet is required|network error|timeout|aborted|econnrefused|enotfound/i.test(
    msg,
  );
}

export function toUserError(err, fallback = 'Something went wrong') {
  if (isNetworkFailure(err)) {
    return 'Network error. No internet access.';
  }
  const msg = String(err?.message || '').trim();
  return msg || fallback;
}
