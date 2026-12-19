# TalaByahe Demonstration Script

**Duration:** 12 to 15 minutes

**Objective:** Demonstrate one complete trip cycle from trip start, ticket issuance and printing, trip end, remittance, and verification on the admin portal.

## 1. Preparation

1. Charge the Android phone and the thermal printer.
2. Turn on Bluetooth and pair the thermal printer with the phone.
3. Install the latest TalaByahe APK on the phone.
4. Open the admin portal on the laptop and sign in.
5. Open the API health page and wait until the server responds successfully.
6. Confirm that Route 1, fares, and at least one available bus are ready.
7. Confirm that the conductor account is not day-locked and that no trip is currently active.
8. Load paper into the printer.
9. Sign in the conductor on the phone and leave the app on the Home screen.
10. Leave the admin portal on the Dashboard.

**Accounts used in the demonstration**

- Administrator: `admin@talabyahe.ph`
- Conductor: `EMP-001`
- Inspector: `INS-001`
- Cashier: `CSH-001`

## 2. Opening

**Say:** "Good morning. We will now demonstrate TalaByahe, our provincial bus ticketing and fare management system. The system has two main interfaces: the Admin Web Portal for management and dispatch, and the Conductor Android Application for issuing and printing tickets. We will walk through one complete flow: start a trip, issue and print a ticket, end the trip, complete remittance, and verify the records on the portal."

## 3. System Overview

**Say:** "The conductor phone and the admin portal connect to the same cloud server and database. Ticket printing uses Bluetooth, so a receipt can be printed without internet. Tickets issued offline are saved on the phone and sent to the server automatically when the connection returns."

## 4. Admin Portal

### 4.1 Dashboard

**Do:**

1. Show the Dashboard.

**Say:** "This is the Dashboard. It shows today’s trips, tickets sold, revenue, and active trips. All dates and times follow Philippine Time. Only approved trips are counted under today’s trips."

### 4.2 Employees

**Do:**

1. Open Employees.

**Say:** "This page manages conductors, inspectors, and cashiers. The status shows whether an employee is currently online. A Day Locked badge means the conductor has already remitted for the day."

### 4.3 Routes and Fares

**Do:**

1. Open Routes.
2. Open Fares.

**Say:** "Routes define the ordered stops of each line. Fares are managed through a fare matrix by stop pair. When a regular fare is saved, the Senior, PWD, and Student discounted fares are generated from the discount rates set by the administrator."

### 4.4 Monitoring and Support

**Do:**

1. Open Monitoring.
2. Open Support.
3. Return to the Dashboard.

**Say:** "Monitoring shows trip summary, ticket activity, print counts, and buses. Support shows issue reports submitted by conductors, including the time each report was submitted."

## 5. Start Trip

**Do:**

1. On the phone, show the Home screen.
2. Tap Start Trip.
3. Select Route 1 and an available bus.
4. Tap Start.
5. Show Waiting for admin approval.
6. On the laptop, approve the Trip Start Request.
7. On the phone, wait until the Active Trip card appears.

**Say:** "This is the conductor account. Starting a trip requires internet and administrator approval. After approval, the trip becomes active, the bus is marked On Trip, and the fare matrix is saved on the phone for offline ticketing."

## 6. Issue Ticket and Print

**Do:**

1. Tap Issue Ticket.
2. Select the origin.
3. Select the destination.
4. Select Senior as the discount.
5. Select Yes for baggage and enter 20 as the baggage amount.
6. Show the computed fare.
7. Tap Generate Ticket.
8. Show the Digital Receipt and the ticket number.
9. Tap Print and confirm the paired printer.
10. Show the printed receipt.
11. Tap Back to Home.

**Say:** "Origin and destination follow the route order. The selected discount applies the discounted fare from the admin fare matrix. The baggage fee is added to the passenger fare. The total is shown with two decimal places. The ticket number follows the format TKT, conductor number, then sequence number. The receipt screen remains until the ticket is printed. Printing uses Bluetooth. Each ticket may be printed up to three times. Print count and print time are saved on the phone and synced to the portal."

## 7. Offline Ticketing

**Do:**

1. Turn off internet on the phone.
2. Issue another ticket.
3. Print the ticket.
4. Turn the internet back on.
5. Return to Home and wait for the ticket to sync.

**Say:** "While offline, the conductor can still issue and print tickets using the saved fare matrix. When internet returns, the tickets sync automatically, including the original issue time, and appear on the admin portal."

## 8. Inspector Mode

**Do:**

1. Open the menu and tap Inspector Mode.
2. Sign in as INS-001.
3. Select a stop.
4. Show the number of tickets on board.
5. Tap Print Report.
6. Tap Leave Inspector Mode.

**Say:** "Inspector Mode shows the active trip and the tickets still on board at the selected stop. The printed inspector report shows the stop, ticket count, time, and inspector name."

## 9. End Trip

**Do:**

1. On the phone, tap End Trip.
2. Review the Trip Summary.
3. Confirm End Trip.
4. Show Waiting for admin approval.
5. On the laptop, approve the Trip End Request.
6. Confirm that the phone returns to Home.

**Say:** "Ending a trip also requires administrator approval. After approval, the trip is marked Ended and the bus returns to Available."

## 10. Remittance

**Do:**

1. Open the menu and tap Remittance Mode.
2. Sign in as CSH-001.
3. Show Today’s Summary.
4. Tap Confirm Remittance and Lock.
5. Confirm the remittance.
6. Show the Already remitted today banner.
7. Tap Leave Remittance Mode.
8. Show the Day Locked screen on the conductor Home.

**Say:** "The cashier confirms the conductor’s collection for the day. After locking, the remittance screen remains until Leave Remittance Mode is pressed. After leaving, the conductor is day-locked and cannot start another trip until the next day, unless the administrator unlocks the account."

## 11. Verification on the Admin Portal

**Do:**

1. Open the Dashboard and show the updated totals.
2. Open Monitoring and show Ticket Activity.
3. Show Trip Summary with Ended status.
4. Open Reports.
5. Select Daily Earnings Summary for today.
6. Show the preview.
7. Generate the Excel file.

**Say:** "The records from the conductor app now appear on the portal: trip status, ticket numbers, print counts, fares, and revenue. Reports may be exported to Excel."

## 12. Closing

**Say:** "In summary, TalaByahe covers the full operational cycle: admin-managed routes and fares, approved trip start and end, automated fare computation with discounts and baggage, Bluetooth printing, offline ticket issuance with automatic sync, inspector checking, and end-of-day remittance lock. We are ready for your questions."

## 13. Demonstration Sequence

1. Prepare the phone, printer, and admin portal.
2. Present the opening and system overview.
3. Show Dashboard, Employees, Routes, Fares, Monitoring, and Support.
4. Start the trip on the phone and approve it on the portal.
5. Issue a discounted ticket with baggage and print the receipt.
6. Demonstrate offline ticket issuance and sync.
7. Demonstrate Inspector Mode.
8. End the trip on the phone and approve it on the portal.
9. Complete remittance and show Day Locked.
10. Verify the records on Monitoring and Reports.
11. Deliver the closing statement.
