# TalaByahe User Manual

**A Provincial Bus Ticketing and Fare Management System**
Admin Web Portal, Conductor / Inspector / Remittance Mobile Application, and Cloud Server

---

## 1. Introduction

### 1.1 Purpose of this manual

This manual explains how to use the TalaByahe system. It is written for the people who operate the system every day: the **administrator**, the bus **conductors**, the **inspectors**, and the **cashiers**. It describes every screen, button, and message a user will see, and gives step-by-step procedures for each task.

### 1.2 What TalaByahe does

TalaByahe replaces handwritten bus tickets with a digital ticketing process:

- A conductor starts a trip, issues tickets from a mobile phone, and prints a receipt on a small Bluetooth thermal printer.
- The system computes each fare automatically from the origin, the destination, the passenger discount type, and an optional baggage fee.
- An inspector checks how many tickets are on board at any stop and can print a short report.
- A cashier receives the conductor's collection at the end of the day and locks the conductor's account for that day (remittance).
- The administrator manages employees, routes, fares, and buses; approves trip requests; monitors live activity; and generates reports from a web portal.
- Tickets can be issued and printed even when the phone has no internet. They are stored on the phone and sent to the server automatically when the connection returns.

### 1.3 System components

| Component | Used by | Where it runs |
|---|---|---|
| Admin Web Portal | Administrator | Any web browser on a laptop or computer |
| Conductor Mobile App (Android) | Conductor, Inspector, Cashier | Android phone |
| Server and Database (cloud) | Runs in the background | Internet-hosted server and database |
| Bluetooth Thermal Printer | Conductor, Inspector | Paired with the Android phone |

```text
Conductor phone  --internet-->  Server + Database  <--internet--  Admin web portal
       |
       +--Bluetooth--> Thermal printer
```

### 1.4 User roles

| Role | Signs in through | What the role can do |
|---|---|---|
| **Administrator** | Admin Web Portal | Manage employees, routes, fares, and buses; approve or reject trip start and end requests; unlock a day-locked conductor; monitor trips and tickets; generate reports; read support reports |
| **Conductor** | Mobile app (default mode) | Start and end trips, issue and print tickets, view passengers and the trip summary, submit issue reports |
| **Inspector** | Mobile app, "Inspector Mode" | View tickets on board at a chosen stop and print an inspection report |
| **Cashier** | Mobile app, "Remittance Mode" | Review a conductor's earnings for the day, confirm remittance, and lock the conductor for the day |

### 1.5 Requirements

**Administrator (web portal)**
- A computer with a current web browser (Chrome, Edge, or Firefox).
- An internet connection.

**Conductor, Inspector, and Cashier (mobile app)**
- An Android phone, Android 8.0 or newer recommended. iPhones are not supported.
- The TalaByahe application installed (APK file).
- A Bluetooth Classic 58 mm thermal printer (for example PT-210 or MTP-2 class) for printing tickets and reports.
- Internet access for sign-in, starting and ending trips, and remittance. (Issuing and printing tickets can be done offline. See Section 9.)

---

## 2. Getting Started

### 2.1 Installing the mobile application

1. Download the TalaByahe `.apk` file to the Android phone (from the link or file provided by the administrator).
2. Open the downloaded file. If Android asks, allow **Install unknown apps** for the app you used to open the file.
3. Tap **Install**, then **Open**.
4. When the app is first used with the printer, Android asks for **Bluetooth** (and on older phones, **Location**) permission. Tap **Allow**.
5. To update the app later, install the newer APK over the old one. You do not need to uninstall first.

### 2.2 Pairing the thermal printer

The app can only use printers that are already paired with the phone.

1. Turn on the printer.
2. On the phone, open **Settings > Bluetooth** and turn Bluetooth on.
3. Select the printer from the list of available devices and pair it (enter the printer's PIN if asked, commonly `0000` or `1234`).
4. Return to the TalaByahe app. The printer now appears in the printer list.

### 2.3 Opening the admin portal

1. Open a web browser and go to the portal address provided by the system administrator.
2. The Login page appears. See Section 3.1.

### 2.4 Sample accounts

The following accounts are created when the system is first set up. Change the passwords before real use.

| ID / Username | Name | Role | Password |
|---|---|---|---|
| admin@talabyahe.ph | Administrator | Admin Portal | `talabyahe14` |
| EMP-001 | Juan Dela Cruz | Conductor | `conductor14` |
| EMP-002 | Maria Santos | Conductor | `conductor14` |
| INS-001 | Pedro Reyes | Inspector | `inspector14` |
| CSH-001 | Ana Lopez | Cashier | `cashier14` |

Employee IDs are created automatically by the system: **EMP-** for conductors, **INS-** for inspectors, and **CSH-** for cashiers, followed by a three-digit number.

---

## 3. Administrator Guide (Admin Web Portal)

### 3.1 Signing in and out

**To sign in**

1. Open the portal. The Login page shows the TalaByahe logo and the title **Admin Portal**.
2. Type the **Username**.
3. Type the **Password**. Click the eye icon to show or hide the password.
4. Click **Sign in**.

If the username or password is wrong, the message **Invalid username or password** appears. If the server cannot be reached, a connection error is shown instead.

The portal remembers the sign-in on that browser until you sign out.

**To sign out**

1. Click **Sign out** at the bottom of the left sidebar.
2. In the box **Sign out**, click **Sign out** to confirm (or **Cancel** to stay).

*[Insert Figure A-1: Admin Portal login page]*

### 3.2 The portal layout

The left sidebar contains the portal logo, the menu, a **Philippine Time** clock, and the **Sign out** button.

| Menu item | Purpose |
|---|---|
| **Dashboard** | Live summary of today's trips, tickets, and revenue |
| **Employees** | Add, edit, delete employees; unlock a day-locked conductor |
| **Routes** | Manage routes and their stops |
| **Fares** | Manage regular fares, discounted fares, and discount percentages |
| **Monitoring** | Trip summary, ticket activity, and bus management |
| **Reports** | Generate and download reports as Excel files |
| **Support** | View issue reports sent by conductors |

All times are shown in Philippine Time (Asia/Manila).

### 3.3 Approving trip requests (appears on every page)

When a conductor asks to start or end a trip, a request box appears automatically on whatever page the administrator is viewing. It cannot be closed without a decision.

1. Read the request. It shows **Trip Start Request** or **Trip End Request**, the conductor's name and ID, and the **Trip**, **Route**, and **Bus**.
2. Click **Approve** to allow it, or **Reject** to refuse it.
3. A "Please wait" message appears while the system processes the decision.

| Request | If you click Approve | If you click Reject |
|---|---|---|
| **Trip Start Request** | The trip becomes **Active**, the bus becomes **On Trip**, and the conductor can issue tickets | The trip becomes **Rejected** and the conductor is told the request was rejected |
| **Trip End Request** | The trip becomes **Ended** and the bus becomes **Available** | The trip returns to **Active** and the conductor can continue |

If a request is not answered within about 5 minutes, the conductor's app times out and the conductor must try again.

*[Insert Figure A-2: Trip Start Request box]*

### 3.4 Dashboard

The Dashboard refreshes by itself every 5 seconds. It shows today's figures:

| Card | Meaning |
|---|---|
| **Today's Trips** | Trips that started today and have been approved (Active, Ending, or Ended). Pending and rejected trips are not counted |
| **Tickets Sold** | Tickets issued today |
| **Revenue (₱)** | Total fares collected today (baggage included) |
| **Active Trips** | Trips running right now |

Below the cards, the **Active Trips** section lists every running trip with its **Trip**, **Route**, **Bus**, **Conductor**, **Tickets**, and **Earnings**, followed by a **Tickets Issued** table (**Ticket ID**, **From → To**, **Fare**, **Time**, **Conductor**).

*[Insert Figure A-3: Dashboard]*

### 3.5 Employees

Open **Employees** from the sidebar. The **Employee List** table shows **ID**, **Name**, **Role**, and **Status**.

- **Active** means the employee's app is open and connected right now.
- **Inactive** means the app is closed or offline.
- A yellow **Day Locked** badge next to a conductor's name means the conductor has already remitted today and is locked out until tomorrow.

Use the dropdown above the table to filter by **All**, **Conductor**, **Inspector**, or **Cashier**. The list updates automatically.

Every change on this page needs the **admin password** as a safety check.

**To add an employee**

1. Click **+ Add Employee**.
2. Type the **Full Name**.
3. Choose the **Role** (Conductor, Inspector, or Cashier).
4. Type the **Employee Password** (at least 4 characters). This is the password the employee will use on the mobile app.
5. Type the **Admin Password**.
6. Click **Save Employee**. The system assigns the ID automatically (for example `EMP-003`).

**To edit an employee**

1. Click the pencil icon on the employee's row.
2. Change the **Full Name** or **Role**. (The Employee ID cannot be changed.)
3. Click **Save Changes**, enter the **Admin Password**, and click **Confirm Save**.

**To change an employee's password**

1. Click the pencil icon, then **Change password**.
2. Type the **New Employee Password** (at least 4 characters) and the **Admin Password**.
3. Click **Save Password**.

**To delete an employee**

1. Click the trash-can icon on the employee's row.
2. Type the admin password in **Password** and click **Delete**.
3. An employee who still has an active or pending trip cannot be deleted. The system shows a message explaining this.

**To unlock a day-locked conductor**

Use this when a conductor must work again after the cashier has already locked the day.

1. Find the conductor with the **Day Locked** badge.
2. Click the open-lock icon (**Unlock day**).
3. Type the **Admin Password** and click **Unlock**.

*[Insert Figure A-4: Employees page]*

### 3.6 Routes

Open **Routes**. The **Route List** shows each route's **Code**, **Name**, **Stops** (shown in order, joined by arrows), and **Distance** in km.

**To add a route**

1. Click **+ Add Route**.
2. Enter the **Route Name**, **Route Code**, and **Distance (km)**.
3. In **Stops (comma-separated)**, type the stops in the order the bus travels, separated by commas. Example: `0 km (Cubao), 23 km (Alabang), 51 km (Mayapa)`. At least two stops are required.
4. Type the **Admin Password** and click **Save Route**.

The order of the stops is important. It decides the direction of travel and the layout of the fare table.

**To edit a route**

1. Click the pencil icon, change the fields, and click **Save Changes**.
2. Enter the **Admin Password** and click **Confirm Save**.

**To delete a route**

1. Click the trash-can icon, enter the admin password in **Password**, and click **Delete**.
2. A route cannot be deleted while a trip on it is still running. Buses assigned to a deleted route become unassigned.

### 3.7 Fares

Open **Fares**. The page has two cards: **Regular Fare** and **Discounted Fare**. If there is more than one route, a dropdown lets you choose which route to view.

**Reading the fare table.** The table is a grid. The stops run across the top and down the side. Find the origin column and the destination row to read the fare. A fare entered once is used in both directions. A dash (—) marks an unused cell and a dot (·) marks a pair that has no fare yet.

**To add a regular fare**

1. Click **+ Add Fare**.
2. Choose the **Route**, **From** stop, and **To** stop (they must be different).
3. Type the **Fare (₱)**.
4. Type the **Admin Password** and click **Save Fare**.

When you save a regular fare, the system automatically creates the **Senior**, **PWD**, and **Student** discounted fares for that stop pair.

**To edit or delete a fare**

1. Click the fare amount in the table. A small box shows the stop pair and the fare, with a pencil icon (edit) and a trash-can icon (delete).
2. To edit, change the **Fare (₱)**, click **Save Changes**, enter the admin password, and click **Confirm Save**.
3. To delete, enter the admin password and click **Delete**. The related discounted fares are deleted too.

**To view discounted fares**

In the **Discounted Fare** card, choose **Senior**, **PWD**, or **Student** from the dropdown. These tables are read-only. They are calculated from the regular fare and the discount percentage.

**To change the discount percentages**

1. Click **Change discount rates** at the top of the page.
2. Set the percent for **Senior (%)**, **PWD (%)**, and **Student (%)** (0 to 100). The default is 20 for each.
3. Type the **Admin Password** and click **Apply**.

All discounted fares are recalculated from the regular fares and the new percentages. The formula is:

> Discounted fare = Regular fare × (1 − percent ÷ 100), rounded to 2 decimal places.

*[Insert Figure A-5: Fares page with the regular fare table]*

### 3.7.1 How fares are applied to a ticket

When a conductor issues a ticket, the app looks up the regular fare, or the discounted fare if the passenger is Senior, PWD, or Student, for the chosen stops. If baggage is declared, the baggage fee is added. The ticket total is:

> Ticket total = Passenger fare (regular or discounted) + Baggage fee

### 3.8 Monitoring

Open **Monitoring**. It refreshes automatically every 5 seconds. It shows three summary cards (**Today's Trips**, **Tickets Today**, **Revenue Today**) and three tables.

**Date filter.** The **Trip Summary** and **Ticket Activity** tables each have a filter icon. Click it, choose a date, then click **Okay**. The table shows that day's records. Choose today's date to go back to today.

**Trip Summary.** Shows **Trip**, **Route**, **Bus**, **Conductor**, **Started**, **Ended**, **Tickets**, **Earnings**, and **Status**. The statuses mean:

| Status | Meaning |
|---|---|
| **Pending** | The conductor asked to start and is waiting for approval |
| **Active** | The trip is running |
| **Ending** | The conductor asked to end the trip and is waiting for approval |
| **Ended** | The trip is finished |
| **Rejected** | The start request was refused |

**Ticket Activity.** Shows **Ticket ID**, **Route**, **From → To**, **Fare**, **Prints**, **Time**, and **Conductor** for the chosen date. The **Prints** column is the number of times the ticket was printed. A ticket can be printed at most 3 times. The time shown is when the ticket was issued, even if it was issued offline.

**Buses.** Lists each bus's **Bus ID**, **Plate**, and **Status** (**Available** or **On Trip**).

- *To add a bus:* click **+ Add Bus**, type the **Bus ID** (example `BUS-102`), the **Plate** (example `ABC 1234`), and the **Admin Password**, then click **Save Bus**.
- *To edit a bus:* click the pencil icon, change the **Plate**, click **Save Changes**, enter the admin password, and click **Confirm Save**. The Bus ID cannot be changed.
- *To delete a bus:* click the trash-can icon, enter the admin password, and click **Delete**. A bus that is on a trip cannot be deleted.

*[Insert Figure A-6: Monitoring page]*

### 3.9 Reports

Open **Reports**. The **Generate Report** card has three choices.

| Report Type | What it contains |
|---|---|
| **Daily Earnings Summary** | Every ticket issued on the date: Ticket ID, route segment, fare, discount, conductor, and time |
| **Per-Trip Performance** | Every trip that started on the date: trip, route, bus, conductor, tickets, and earnings |
| **Conductor Collection Report** | Per conductor: trips, tickets, and revenue, highest revenue first |

**To generate a report**

1. Choose the **Report Type**.
2. Choose the **Date** (today by default).
3. A **Preview** appears below the controls and updates when you change the type or date.
4. Click **Generate** to download the report as an Excel file named `TalaByahe-<type>-<date>.xlsx`.

The Daily Earnings Summary file ends with a total row. Only approved trips (Active, Ending, or Ended) are included in the trip-based reports.

*[Insert Figure A-7: Reports page]*

### 3.10 Support

Open **Support**. The **Issue Reports** table lists reports sent by conductors from the mobile app. It refreshes every 5 seconds. Use the filter icon to choose a date.

| Column | Meaning |
|---|---|
| **Reference** | Report number, for example `RPT-261217-001` |
| **Submitted** | Date and time the report was sent |
| **Reported by** | The conductor who sent it |
| **Trip from** | The conductor's active trip at the time, or a dash if none |
| **Category** | The type of problem |
| **Description** | The conductor's remarks |

This page is for reading only.

*[Insert Figure A-8: Support page]*

---

## 4. Conductor Guide (Mobile App)

### 4.1 Signing in

1. Open the **TalaByahe** app. The login screen shows **Conductor App**.
2. The **Employee ID** field already contains `EMP-`. Complete it (example: `EMP-001`).
3. Type the **Password**. Tap **Show** to see the password.
4. Tap **Sign In**.

If you forget your password, tap **Forgot password?** and contact the administrator, who can reset it from the portal.

| Message | What it means |
|---|---|
| **Invalid employee ID or password** | The ID or password is wrong |
| **Use Inspector Mode to sign in with this account** | This is an inspector account. Sign in through Inspector Mode |
| **Use Remittance Mode to sign in with this account** | This is a cashier account. Sign in through Remittance Mode |
| **Network error. No internet access.** | The phone has no connection. Sign-in needs internet |

Once signed in, the app stays signed in until you sign out.

*[Insert Figure B-1: Conductor login screen]*

### 4.2 The Home screen

The Home screen shows **Hello, <your name>!** and your employee ID.

- A yellow notice, **You are offline — connect to the internet to sync to the server**, appears when the phone has no connection.
- With **no active trip**, the screen shows **No active trip**, then **Today's Summary** (**Total Earnings**, **Total Trips**, **Total Tickets**) and a **Past Trips** list for today.
- With an **active trip**, a red **Active Trip** card shows the route, the bus plate, the number of **Passengers**, and the **Earnings**. Earnings are always shown with two decimal places.
- If the day has been remitted, a **Day Locked** card appears and the main button is disabled until tomorrow. See Section 7.

Buttons on the Home screen:

| Button | When it appears | Action |
|---|---|---|
| **Start Trip** | No active trip | Opens the Start Trip screen |
| **Issue Ticket** | Active trip | Opens the Issue Ticket screen |
| **View Passengers (n)** | Active trip | Opens the passenger list |
| **End Trip** | Active trip | Opens the Trip Summary, from where you request to end the trip |
| **PRINTER SETUP** | Active trip | Shows the list of paired Bluetooth printers |
| **Day Locked** (grey) | After remittance | Disabled |

**The menu.** Tap the ☰ button at the top right to open the side menu:

| Menu item | Notes |
|---|---|
| **View Passengers** | Only during an active trip |
| **Trip Summary** | Only during an active trip |
| **Issue a Report** | Always available |
| **Inspector Mode** | Always available |
| **Remittance Mode** | Hidden during an active trip |
| **Sign out** | Not allowed during an active trip, or while tickets are still waiting to sync |

*[Insert Figure B-2: Home screen without a trip]*
*[Insert Figure B-3: Home screen with an active trip]*

### 4.3 Starting a trip

Starting a trip needs internet.

1. On the Home screen, tap **Start Trip**.
2. Choose the **Route**. Only active routes are listed.
3. Choose the **Bus**. Only available buses are listed, shown as the bus ID and plate.
4. Tap **Start**.
5. The screen shows **Waiting for admin approval**. The administrator approves or rejects the request in the web portal. The app checks every few seconds and waits up to 5 minutes.
6. When approved, the app returns to Home with the **Active Trip** card. The fare table for the route is saved on the phone so that tickets can still be issued offline.

| Message | What it means |
|---|---|
| **Trip start was rejected by admin.** | The administrator refused. Contact dispatch |
| **Timed out waiting for admin approval** | No decision within 5 minutes. Try again |
| **Day already remitted. App is locked until tomorrow.** | You have already remitted today |
| **Bus is not available** | Another trip is using the bus |
| **Conductor or bus already has an active or pending trip** | Finish or cancel the existing trip first |
| **Network error. No internet access.** | Connect to the internet and try again |

*[Insert Figure B-4: Start Trip screen]*

### 4.4 Issuing a ticket

1. On the Home screen, tap **Issue Ticket**.
2. Choose the **Origin**. The last stop of the route is not offered as an origin.
3. Choose the **Destination**. Only stops after the origin are offered, because buses travel in one direction.
4. Choose the **Discount**: **No discount**, **Senior**, **PWD**, or **Student**.
5. Choose **Baggage**: **No** or **Yes**. If **Yes**, type the **Baggage amount** (greater than zero).
6. Check the fare box:
   - **Computed Fare** (or **Fare after discount**) shows the passenger fare.
   - **Regular fare** is shown when a discount is applied.
   - **Fare ₱x + Baggage ₱y** is shown when baggage is added.
   - The large amount is the total the passenger pays, always with two decimal places.
7. Tap **Generate Ticket**. The digital receipt opens.

Possible messages in the fare box: **Origin and destination must differ**, **No fare found for this segment**, **No discounted fare found for this segment**, and **Enter a valid baggage amount**. The **Generate Ticket** button stays disabled until the fare is valid.

**Offline.** If the phone is offline, the ticket is still created using the fare table saved on the phone. If a fare for that stop pair was never saved, the app shows **No cached fare for this segment. Connect once to load fares, then try again.**

*[Insert Figure B-5: Issue Ticket screen]*

### 4.5 The digital receipt and printing

After a ticket is generated, the **Digital Receipt** screen opens. It shows the company header, the ticket number, the date, **From**, **To**, **Time**, **Conductor**, any discount (type and percent), any baggage, and the **TOTAL FARE**.

**Ticket number.** Each ticket has a unique number such as `TKT-1-0001`. The first number is the conductor's employee number (`EMP-001` is 1) and the second is a running count for that conductor. It does not restart each day.

**To print**

1. Make sure the printer is on and paired with the phone.
2. Tap **Print**.
3. If a printer was used before, the app asks **Use <printer name>?** Tap **Print** to use it or **Change printer** to pick another.
4. If no printer is saved, the **Select Printer** list opens. Tap your printer. If it is not shown, pair it in the phone's Bluetooth settings and tap **Refresh**.
5. When printing succeeds, **Ticket Sent: Receipt successfully printed.** appears.
6. Tear off the receipt and give it to the passenger.

**Reprinting.** After the first print the button becomes **Reprint**. Each ticket can be printed at most **3 times**. After that the button reads **Print limit reached**.

**Leaving the receipt.** You cannot leave the Receipt screen until the ticket has been printed at least once. The back button is disabled on this screen. After one successful print, two buttons become active:

- **Back to Home**
- **Issue Another Ticket**

If the app is closed or the phone restarts before the first print, the app reopens on the same receipt so the ticket is never lost.

If printing fails, **Print Error: Please select an appropriate printer and try again.** appears. A failed print does not count toward the 3 prints. Tap **Select Printer** to choose another printer, or check that the printer is on, has paper, and is close to the phone.

*[Insert Figure B-6: Digital receipt]*
*[Insert Figure B-7: Printed ticket]*

**What the printed ticket shows**

1. H.M. TRANSPORT, INC., address, and tax details
2. "Provincial Bus Ticket Invoice"
3. Ticket number and issue date
4. From, To, Time, Conductor
5. If discounted: regular fare, discount percent, and discount type
6. If baggage: Fare, Baggage, and Total. Otherwise **TOTAL FARE**

The printer prints the peso sign as **P**.

### 4.6 Viewing passengers

Tap **View Passengers (n)** on Home (or **View Passengers** in the menu). The **Passenger Monitor** lists every ticket of the current trip with the ticket number, fare, **From → To**, and the order and time issued. The newest ticket is at the top. Tickets that have not yet reached the server appear with a cream background and a red left edge.

### 4.7 Trip summary and ending a trip

Ending a trip needs internet.

1. Tap **End Trip** on Home (or open **Trip Summary** from the menu).
2. Review **Trip Details**: bus, conductor, number of passengers, **Total Earnings**, and the **Ticket Breakdown**.
3. Tap **End Trip**, then confirm with **End Trip** in the box **Request admin approval to finish this trip?**
4. The screen shows **Waiting for admin approval**. The administrator approves the request in the portal.
5. When approved, the trip ends and the app returns to Home. The trip appears under **Past Trips**.

| Message | What it means |
|---|---|
| **Sync offline tickets before ending the trip** | Some tickets are still waiting to be sent. Connect to the internet and wait a moment |
| **Trip end was rejected by admin** | The trip stays active |
| **Timed out waiting for admin approval to end trip** | Try again |
| **Network error. No internet access.** | Connect to the internet |

*[Insert Figure B-8: Trip Summary screen]*

### 4.8 Reporting an issue

Use this to tell dispatch about a problem. It can be used with or without an active trip.

1. Open the menu (☰) and tap **Issue a Report**.
2. Choose a **Category**: **Vehicle Issue**, **Passenger Incident**, **Route Problem**, **Fare Dispute**, **Safety Concern**, or **Other**.
3. In **Remarks**, describe what happened and what was done about it.
4. Tap **Submit Report**.
5. A confirmation shows the reference number. The report appears on the administrator's Support page with the time it was sent.

Reports need internet. If the phone is offline, **Network error. No internet access.** appears and the report is not saved, so submit it again when connected.

*[Insert Figure B-9: Issue Report screen]*

### 4.8.1 Printer setup

Tap **PRINTER SETUP** on the Home screen (during an active trip) to see the paired Bluetooth devices. The list is for checking only. You choose the printer to use when you tap **Print** on a receipt. If the list is empty, pair the printer in the phone's Bluetooth settings and tap **Refresh**.

### 4.9 Signing out

Open the menu and tap **Sign out**, then confirm. You cannot sign out during an active trip (**You cannot sign out while on an active trip. End the trip first.**) or while tickets are waiting to sync (**Sync offline tickets before signing out.**).

---

## 5. Inspector Guide (Inspector Mode)

Inspector Mode is opened from a phone that is already signed in as a conductor.

### 5.1 Signing in as an inspector

1. On the Home screen, open the menu (☰) and tap **Inspector Mode**.
2. On **Inspector Login**, the **Inspector ID** field starts with `INS-`. Complete it (example: `INS-001`).
3. Type the **Password** and tap **Sign in as Inspector**.

### 5.2 Checking tickets on board

1. The screen shows **Hello, <inspector name>**, the route, and the bus of the trip being checked.
2. In **Filter by stop**, choose the stop you are inspecting.
3. The app shows **<n> ticket(s) on board at this stop**, and lists each ticket with its number, **From → To**, and fare.

A ticket counts as "on board" at a stop if the passenger has boarded at or before that stop and has not yet reached the destination. The list updates by itself every 5 seconds. The screen shows the most recently started active trip. If there is none, it shows **No active trip right now**.

### 5.3 Printing the inspector report

1. Choose the stop in **Filter by stop**.
2. Tap **Print Report**.
3. Choose or confirm the printer, the same way as for a ticket.
4. **Report Sent: Report successfully printed.** appears when done.

The printed report shows the company name, **Inspector Report**, the date, the **Stop**, the number of **Tickets**, the **Time**, and the inspector's name. It does not list individual tickets. There is no limit on how many times it can be printed.

### 5.4 Leaving Inspector Mode

Tap **Leave Inspector Mode**, then **Leave** to return to the conductor account.

*[Insert Figure C-1: Inspector screen]*

---

## 6. Cashier Guide (Remittance Mode)

At the end of the day, the cashier uses the conductor's phone to confirm how much the conductor collected and to lock the conductor's account for the day.

### 6.1 Signing in as a cashier

1. The conductor must have **ended all trips**, because remittance is not available during an active trip.
2. On the conductor's Home screen, open the menu (☰) and tap **Remittance Mode**.
3. On **Remittance Login**, complete the **Cashier ID** (starts with `CSH-`, example `CSH-001`).
4. Type the **Password** and tap **Sign in as Cashier**.

### 6.2 Confirming remittance

1. The screen shows **Hello, <cashier name>** and **Remitting for <conductor name> · <conductor ID>**.
2. Review **Today's Summary**: **Total Earnings**, **Total Trips**, and **Total Tickets**, and the list of **Past Trips**.
3. Count the money received and compare it with **Total Earnings**.
4. Tap **Confirm Remittance & Lock**.
5. In the box **Confirm Remittance**, tap **Confirm & Lock**.
6. **Remittance complete: Day locked for this conductor.** appears. Tap **OK**.

The screen **stays on Remittance Mode**. A green banner reads **Already remitted today**, with the name of the cashier and the time, and the button changes to **Already Remitted**.

If the conductor still has an open trip, the screen shows **Open trip still active** and the button is disabled.

### 6.3 Leaving Remittance Mode

Tap **Leave Remittance Mode**, then **Leave**. The app returns to the conductor's Home screen, which shows **Day Locked**.

*[Insert Figure D-1: Remittance screen]*

---

## 7. Day Lock

After remittance, the conductor is locked for the rest of that calendar day (Philippine Time).

- The Home screen shows **Day Locked – Remitted to cashier. App is locked until tomorrow.**
- The main button is grey and disabled, and a new trip cannot be started.
- The lock ends automatically at the start of the next day.
- If the conductor must work again the same day, the administrator unlocks the account: **Employees > open-lock icon > enter admin password > Unlock** (Section 3.5).
- A locked conductor can still use **Issue a Report**, **Inspector Mode**, and **Sign out**.

---

## 8. A Typical Day (Step by Step)

| Step | Who | Action |
|---|---|---|
| 1 | Administrator | Makes sure routes, fares, buses, and employee accounts are set up |
| 2 | Conductor | Signs in and taps **Start Trip**, chooses the route and bus |
| 3 | Administrator | Approves the **Trip Start Request** |
| 4 | Conductor | Issues a ticket for each passenger and prints the receipt |
| 5 | Inspector (optional) | Opens Inspector Mode, selects a stop, checks the count, and prints the report |
| 6 | Conductor | At the end of the route, taps **End Trip** and waits for approval |
| 7 | Administrator | Approves the **Trip End Request** |
| 8 | Cashier | On the conductor's phone, opens Remittance Mode, checks the total, and taps **Confirm Remittance & Lock** |
| 9 | Administrator | Checks **Dashboard**, **Monitoring**, and **Reports**; downloads the day's reports |

---

## 9. Working Without Internet (Offline Mode)

TalaByahe is designed so that a lack of signal does not stop ticket sales.

| Task | Works offline? |
|---|---|
| Issue a ticket during an active trip | Yes. The ticket is saved on the phone |
| Print and reprint a ticket | Yes. Printing uses Bluetooth only |
| View the receipt, passenger list, and trip summary | Yes (data on the phone) |
| Sign in, start a trip, end a trip | No, internet is needed |
| Submit an issue report | No |
| Inspector live list | No |
| Remittance | No |

**How offline tickets are handled**

1. The ticket gets its **real ticket number** and the **exact date and time** from the phone.
2. The number of prints and the time of each print are also saved on the phone.
3. When the phone is back online, everything is sent to the server automatically. You do not need to press anything. The app tries when the connection returns, when the app is reopened, when the Home screen is opened, and every 15 seconds while tickets are waiting.
4. After syncing, the tickets appear in the administrator's Dashboard, Monitoring, and Reports with the time they were actually issued.

**Important rules**

- The fares for the route are downloaded when the trip starts. Start the trip while online.
- Before ending a trip or signing out, all offline tickets must be synced. The app tells you if some are still waiting.
- Keep the phone's **Automatic date and time** setting turned on, because the ticket time comes from the phone's clock.
- The yellow notice **You are offline — connect to the internet to sync to the server** appears on the Home and Issue Ticket screens while the phone is offline.

---

## 10. Troubleshooting

| Problem | What to do |
|---|---|
| The app says **Network error. No internet access.** | Check mobile data or Wi-Fi. The server may need up to a minute to wake after being idle; wait and try again |
| The printer is not listed | Turn the printer on, pair it in the phone's Bluetooth settings, return to the app, and tap **Refresh** |
| **Print Error** appears | Check that the printer is on, has paper, and is near the phone. Tap **Select Printer** and try again |
| **Custom build required** appears | The app was opened in the wrong version. Install and open the TalaByahe APK provided by the administrator |
| Cannot leave the Receipt screen | Print the ticket once. The buttons are enabled after a successful print |
| **Print limit reached** | A ticket can be printed only 3 times |
| **Start Trip** is greyed out and shows **Day Locked** | The day was remitted. The administrator can unlock the conductor |
| Start request seems stuck | The administrator must approve it in the portal. If 5 minutes pass, try again |
| **Sync offline tickets before ending the trip** | Connect to the internet and wait for the tickets to sync, then try again |
| The ticket time in the portal is wrong | Check that the phone's date and time are set to automatic |
| Forgot password | Contact the administrator to reset it in **Employees > pencil icon > Change password** |
| The admin portal shows **Incorrect admin password** | Re-enter the administrator password carefully |
---

## 11. Glossary

| Term | Meaning |
|---|---|
| **Active (trip)** | A trip that was approved and is running |
| **Admin password** | The administrator's password, asked for before any change is saved in the portal |
| **APK** | The installation file of the Android app |
| **Baggage fee** | An amount the conductor adds to a ticket for baggage |
| **Day Lock** | A conductor's account is locked for the rest of the day after remittance |
| **Discount type** | Senior, PWD, or Student, each with a percentage set by the administrator |
| **Fare table** | The grid of fares between every pair of stops on a route |
| **Heartbeat** | A signal the app sends every few seconds so the portal can show who is **Active** |
| **Offline** | The phone has no internet connection |
| **Pending** | A request that is waiting for the administrator's decision |
| **Remittance** | The conductor handing the day's collection to the cashier |
| **Sync** | Sending data saved on the phone to the server |
| **Ticket number** | The unique number of a ticket, for example `TKT-1-0001` |

---

## 12. Quick Reference

**Ticket number format:** `TKT-<employee number>-<4-digit count>`. Example: `TKT-1-0001` is the first ticket of conductor EMP-001. The count keeps increasing and does not restart each day.

**Print limit:** 3 prints per ticket.

**Trip statuses:** Pending → Active → Ending → Ended (or Rejected).

**Approval wait time:** the app waits up to 5 minutes for the administrator to approve a request.

**Fare formula:** Ticket total = Passenger fare (regular or discounted) + Baggage fee. Discounted fare = Regular fare × (1 − percent ÷ 100).

**Needs internet:** sign-in, start trip, end trip, issue report, inspector list, remittance.

**Works offline:** issue ticket, print ticket, view receipt and passenger list.

---

## 13. List of Figures to Insert

Take a screenshot of each screen named below and place it where the figure note appears in the manual.

| Figure | Screen |
|---|---|
| A-1 | Admin Portal login page |
| A-2 | Trip Start Request box |
| A-3 | Dashboard |
| A-4 | Employees page |
| A-5 | Fares page |
| A-6 | Monitoring page |
| A-7 | Reports page |
| A-8 | Support page |
| B-1 | Conductor login screen |
| B-2 | Home screen without a trip |
| B-3 | Home screen with an active trip |
| B-4 | Start Trip screen |
| B-5 | Issue Ticket screen |
| B-6 | Digital receipt |
| B-7 | Printed ticket |
| B-8 | Trip Summary screen |
| B-9 | Issue Report screen |
| C-1 | Inspector screen |
| D-1 | Remittance screen |
