"""Build a clean Word demo script with no side commentary."""
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

OUT = Path(__file__).parent / "TalaByahe_Demo_Script.docx"
MAROON = RGBColor(0x9B, 0x1C, 0x1C)

doc = Document()
for section in doc.sections:
    section.left_margin = section.right_margin = Inches(1)
    section.top_margin = section.bottom_margin = Inches(1)

style = doc.styles["Normal"]
style.font.name = "Times New Roman"
style.font.size = Pt(12)
style.element.rPr.rFonts.set(qn("w:eastAsia"), "Times New Roman")

for name, size in (("Heading 1", 16), ("Heading 2", 13)):
    st = doc.styles[name]
    st.font.name = "Times New Roman"
    st.font.size = Pt(size)
    st.font.bold = True
    st.font.color.rgb = RGBColor(0, 0, 0)
    st.element.rPr.rFonts.set(qn("w:eastAsia"), "Times New Roman")


def p(text="", bold=False, italic=False, center=False, size=None, space_after=6):
    para = doc.add_paragraph()
    if center:
        para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    para.paragraph_format.space_after = Pt(space_after)
    run = para.add_run(text)
    run.bold = bold
    run.italic = italic
    run.font.name = "Times New Roman"
    if size:
        run.font.size = Pt(size)
    return para


def say(text):
    para = doc.add_paragraph()
    para.paragraph_format.left_indent = Inches(0.25)
    para.paragraph_format.space_after = Pt(8)
    label = para.add_run("Say: ")
    label.bold = True
    body = para.add_run(f'"{text}"')
    body.italic = True


def do_line(text):
    para = doc.add_paragraph(style="List Number")
    para.clear()
    # Keep numbering simple as plain text blocks under Do:
    run = para.add_run(text)
    run.font.name = "Times New Roman"
    run.font.size = Pt(12)


def do_items(items):
    p("Do:", bold=True, space_after=2)
    for i, item in enumerate(items, 1):
        para = doc.add_paragraph()
        para.paragraph_format.left_indent = Inches(0.25)
        para.paragraph_format.first_line_indent = Inches(-0.25)
        para.paragraph_format.space_after = Pt(2)
        para.add_run(f"{i}. {item}")


def page_break():
    doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)


# Cover
for _ in range(5):
    doc.add_paragraph()
p("APPENDIX", bold=True, center=True, size=14)
p("DEMONSTRATION SCRIPT", bold=True, center=True, size=22)
doc.paragraphs[-1].runs[0].font.color.rgb = MAROON
p("TalaByahe", bold=True, center=True, size=18)
p(
    "Provincial Bus Ticketing and Fare Management System",
    italic=True,
    center=True,
    size=12,
)
p("Admin Web Portal and Conductor Mobile Application", center=True, size=12)
page_break()

# Title
doc.add_heading("TalaByahe Demonstration Script", level=1)
p("Duration: 12 to 15 minutes")
p(
    "Objective: Demonstrate one complete trip cycle from trip start, ticket issuance and printing, trip end, remittance, and verification on the admin portal."
)

doc.add_heading("1. Preparation", level=1)
p("Complete the following before the presentation begins:")
do_items(
    [
        "Charge the Android phone and the thermal printer.",
        "Turn on Bluetooth and pair the thermal printer with the phone.",
        "Install the latest TalaByahe APK on the phone.",
        "Open the admin portal on the laptop and sign in.",
        "Open the API health page and wait until the server responds successfully.",
        "Confirm that Route 1, fares, and at least one available bus are ready.",
        "Confirm that the conductor account is not day-locked and that no trip is currently active.",
        "Load paper into the printer.",
        "Sign in the conductor on the phone and leave the app on the Home screen.",
        "Leave the admin portal on the Dashboard.",
    ]
)

p("Accounts used in the demonstration:", bold=True, space_after=4)
p("Administrator: admin@talabyahe.ph")
p("Conductor: EMP-001")
p("Inspector: INS-001")
p("Cashier: CSH-001")

doc.add_heading("2. Opening", level=1)
say(
    "Good morning. We will now demonstrate TalaByahe, our provincial bus ticketing and fare management system. The system has two main interfaces: the Admin Web Portal for management and dispatch, and the Conductor Android Application for issuing and printing tickets. We will walk through one complete flow: start a trip, issue and print a ticket, end the trip, complete remittance, and verify the records on the portal."
)

doc.add_heading("3. System Overview", level=1)
say(
    "The conductor phone and the admin portal connect to the same cloud server and database. Ticket printing uses Bluetooth, so a receipt can be printed without internet. Tickets issued offline are saved on the phone and sent to the server automatically when the connection returns."
)

doc.add_heading("4. Admin Portal", level=1)

doc.add_heading("4.1 Dashboard", level=2)
do_items(["Show the Dashboard."])
say(
    "This is the Dashboard. It shows today’s trips, tickets sold, revenue, and active trips. All dates and times follow Philippine Time. Only approved trips are counted under today’s trips."
)

doc.add_heading("4.2 Employees", level=2)
do_items(["Open Employees."])
say(
    "This page manages conductors, inspectors, and cashiers. The status shows whether an employee is currently online. A Day Locked badge means the conductor has already remitted for the day."
)

doc.add_heading("4.3 Routes and Fares", level=2)
do_items(["Open Routes.", "Open Fares."])
say(
    "Routes define the ordered stops of each line. Fares are managed through a fare matrix by stop pair. When a regular fare is saved, the Senior, PWD, and Student discounted fares are generated from the discount rates set by the administrator."
)

doc.add_heading("4.4 Monitoring and Support", level=2)
do_items(["Open Monitoring.", "Open Support.", "Return to the Dashboard."])
say(
    "Monitoring shows trip summary, ticket activity, print counts, and buses. Support shows issue reports submitted by conductors, including the time each report was submitted."
)

doc.add_heading("5. Start Trip", level=1)
do_items(
    [
        "On the phone, show the Home screen.",
        "Tap Start Trip.",
        "Select Route 1 and an available bus.",
        "Tap Start.",
        "Show Waiting for admin approval.",
        "On the laptop, approve the Trip Start Request.",
        "On the phone, wait until the Active Trip card appears.",
    ]
)
say(
    "This is the conductor account. Starting a trip requires internet and administrator approval. After approval, the trip becomes active, the bus is marked On Trip, and the fare matrix is saved on the phone for offline ticketing."
)

doc.add_heading("6. Issue Ticket and Print", level=1)
do_items(
    [
        "Tap Issue Ticket.",
        "Select the origin.",
        "Select the destination.",
        "Select Senior as the discount.",
        "Select Yes for baggage and enter 20 as the baggage amount.",
        "Show the computed fare.",
        "Tap Generate Ticket.",
        "Show the Digital Receipt and the ticket number.",
        "Tap Print and confirm the paired printer.",
        "Show the printed receipt.",
        "Tap Back to Home.",
    ]
)
say(
    "Origin and destination follow the route order. The selected discount applies the discounted fare from the admin fare matrix. The baggage fee is added to the passenger fare. The total is shown with two decimal places. The ticket number follows the format TKT, conductor number, then sequence number. The receipt screen remains until the ticket is printed. Printing uses Bluetooth. Each ticket may be printed up to three times. Print count and print time are saved on the phone and synced to the portal."
)

doc.add_heading("7. Offline Ticketing", level=1)
do_items(
    [
        "Turn off internet on the phone.",
        "Issue another ticket.",
        "Print the ticket.",
        "Turn the internet back on.",
        "Return to Home and wait for the ticket to sync.",
    ]
)
say(
    "While offline, the conductor can still issue and print tickets using the saved fare matrix. When internet returns, the tickets sync automatically, including the original issue time, and appear on the admin portal."
)

doc.add_heading("8. Inspector Mode", level=1)
do_items(
    [
        "Open the menu and tap Inspector Mode.",
        "Sign in as INS-001.",
        "Select a stop.",
        "Show the number of tickets on board.",
        "Tap Print Report.",
        "Tap Leave Inspector Mode.",
    ]
)
say(
    "Inspector Mode shows the active trip and the tickets still on board at the selected stop. The printed inspector report shows the stop, ticket count, time, and inspector name."
)

doc.add_heading("9. End Trip", level=1)
do_items(
    [
        "On the phone, tap End Trip.",
        "Review the Trip Summary.",
        "Confirm End Trip.",
        "Show Waiting for admin approval.",
        "On the laptop, approve the Trip End Request.",
        "Confirm that the phone returns to Home.",
    ]
)
say(
    "Ending a trip also requires administrator approval. After approval, the trip is marked Ended and the bus returns to Available."
)

doc.add_heading("10. Remittance", level=1)
do_items(
    [
        "Open the menu and tap Remittance Mode.",
        "Sign in as CSH-001.",
        "Show Today’s Summary.",
        "Tap Confirm Remittance and Lock.",
        "Confirm the remittance.",
        "Show the Already remitted today banner.",
        "Tap Leave Remittance Mode.",
        "Show the Day Locked screen on the conductor Home.",
    ]
)
say(
    "The cashier confirms the conductor’s collection for the day. After locking, the remittance screen remains until Leave Remittance Mode is pressed. After leaving, the conductor is day-locked and cannot start another trip until the next day, unless the administrator unlocks the account."
)

doc.add_heading("11. Verification on the Admin Portal", level=1)
do_items(
    [
        "Open the Dashboard and show the updated totals.",
        "Open Monitoring and show Ticket Activity.",
        "Show Trip Summary with Ended status.",
        "Open Reports.",
        "Select Daily Earnings Summary for today.",
        "Show the preview.",
        "Generate the Excel file.",
    ]
)
say(
    "The records from the conductor app now appear on the portal: trip status, ticket numbers, print counts, fares, and revenue. Reports may be exported to Excel."
)

doc.add_heading("12. Closing", level=1)
say(
    "In summary, TalaByahe covers the full operational cycle: admin-managed routes and fares, approved trip start and end, automated fare computation with discounts and baggage, Bluetooth printing, offline ticket issuance with automatic sync, inspector checking, and end-of-day remittance lock. We are ready for your questions."
)

doc.add_heading("13. Demonstration Sequence", level=1)
steps = [
    "Prepare the phone, printer, and admin portal.",
    "Present the opening and system overview.",
    "Show Dashboard, Employees, Routes, Fares, Monitoring, and Support.",
    "Start the trip on the phone and approve it on the portal.",
    "Issue a discounted ticket with baggage and print the receipt.",
    "Demonstrate offline ticket issuance and sync.",
    "Demonstrate Inspector Mode.",
    "End the trip on the phone and approve it on the portal.",
    "Complete remittance and show Day Locked.",
    "Verify the records on Monitoring and Reports.",
    "Deliver the closing statement.",
]
do_items(steps)

doc.save(OUT)
print("Wrote", OUT)
