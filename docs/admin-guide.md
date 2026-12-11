# Rêga Bus: guide for school admins

Rêga Bus shows parents where the school bus is and when it will reach their home.
Drivers follow the stops in order on their phone. You, the school admin, set everything up and
watch today's trips.

Open the app on your phone or computer, log in with your email and password, and you land on
**My school**.

---

## 1. First login

1. Log in with the email and the temporary password Rêga Bus gave you.
2. The app asks you to choose your own password. Use at least 10 characters
   (a short sentence is easy to remember), then tap **Save password**.
3. You can change it later under **Account → Password**.

---

## 2. Get your school ready

**My school** shows a list called **Get your school ready**. Do the steps in this order.

### Add your buses
1. On **My school**, open **Buses** and tap **Add a bus**.
2. Type the **Plate number** as written on the bus, and the number of **Seats**.
3. Your plan allows a set number of buses. To add more, ask Rêga Bus to raise your plan.

### Add your drivers
1. Open **Drivers** and tap **Add a driver**.
2. Type the driver's name and mobile number, and choose a 4-digit **PIN**.
3. The PIN is shown **only once**. Tap **Copy PIN**, then tell it to the driver **by phone call or in person**.
   The PIN is never in a WhatsApp or Viber message.
4. Under **Invite**, tap **WhatsApp** or **Viber** to send the login link (see "Send an invite" below).
   The driver logs in on the **Driver** tab with their mobile number and PIN.
5. If a driver forgets the PIN, open the driver and type a new one.

### Add your students
1. Open **Students** and tap **Add a student**.
2. Type the **Full name** and **Grade or class**.
3. Pin the **Home** on the map: this is where the bus stops.
   Add a **Note for the driver** if it helps, for example "blue gate, second floor".
4. You can add one parent right here (mobile number and name), or skip it.

### Pin every student's home
If you don't know where a child lives, let the parent send it:
1. Open the student and tap **Make a location link**.
2. Send the link to the parent. They open it **at home** and tap **Use my location**.
3. The home pin appears by itself. The link works once, for 7 days.

Under **Students**, the **No home pin** filter shows who is still missing.

### Add parents
1. Open **Parents** and tap **Add a parent**.
2. Type the parent's **Mobile number** and name, then tick their children.
3. Open the parent, find **Invite**, and tap **Make login link**. Then tap **WhatsApp** (or Viber) and press Send.
   The link works once, for 7 days. It never has a PIN in it.
4. The parent opens the link, types their mobile number (it must be the number you saved; 5 wrong numbers
   stop the link) and chooses their own 4-digit PIN. They are logged in at once.
   The first time, they read and accept the privacy notice.
5. Later (new phone, after logging out) they log in with **mobile number + PIN**. 5 wrong PINs = 15 minutes wait.
6. **Forgot the PIN?** Tap **Make a new login link** and send it. The old link and, once used, the old PIN stop working.
7. The parent page shows how far they got: link made · link opened · PIN chosen · last login.
   In the parents list, **Not logged in yet** shows who still needs a link.
8. You changed a parent's mobile number? Their old PIN stops working: send them a new login link.

### Add a family
Brothers and sisters share one parent login:
1. Open the parent, find **Children**, and tap **Add another child**.
2. Fill in the child and save. The child is linked to this parent at once.

### Import from a file (many students at once)
1. Open **Students** and tap **Import from a file**.
2. Tap **Download template** and open it in Excel or Google Sheets.
3. Write one row for each child. Brothers and sisters: the same parent number on each row.
   Columns with `*` must be filled. The home can stay empty (send a location link later).
4. Save as **CSV UTF-8** and tap **Choose the file**.
5. The app checks the file first and saves nothing yet. It shows how many students and parents will be added,
   and lists problem rows by their row number. Tap **Download problem rows** to fix them in Excel.
6. Tap **Add … students**. The app adds them in groups of 50. If the page closes, open **Import** again and tap **Continue**.
7. Choosing the same file again adds nothing twice.

### Send an invite
On a parent's or driver's page, the **Invite** card has a ready message:
- **WhatsApp** opens the chat with the message typed in. You press **Send**.
- **Viber** opens the chat and copies the message. Paste it and press **Send**.
- **Copy message** / **Copy number** if you use something else.
The card shows when you last opened an invite. It cannot know if the message was delivered.

### Build a route
1. Open **Routes** and tap **Add a route**.
2. Give it a **Route name**, choose **Morning** or **Afternoon**, and set the **Start time**.
3. Choose the **Bus** and the **Driver** (you can choose later).
4. Tap **Add students**, tick the children on this route, and add them.
5. Put the stops in the order the bus drives: drag a stop, or use **Move up** / **Move down**.
6. Tap **Save stops**.

---

## 3. Watch today's trips

The **Today** screen is your home: it opens first and updates by itself. On a computer the menu is on the side;
on a phone it is at the bottom (only the open tab shows its name; tap an icon to open it).

- Four small cards on top: buses **on the road**, children **picked up**, children **absent**, and routes
  **not started** yet.
- The map shows every bus that is on the road now. Tap **Full screen** for a big map; **Close** (or Esc) goes back.
- **Routes today** lists every route with its state:
  - **On the road**: the trip is running. You see how many stops are done.
  - **Later today**: the trip has not started yet.
  - **Not started** (amber): the start time has passed and the driver has not started.
    Call the driver.
  - **Finished**: the trip is over.
  - **No GPS** (red): no new bus position for over a minute. The driver's phone may have
    no signal. Call the driver if it goes on.
- Tap a route to see each child's stop and status, and the **Call** button for the driver.
- **Needs attention** lists what to check now: routes that have not started, buses with no GPS, and students
  without a home pin. Tap a line to open it.
- Under that: one tap to Students, Parents, Buses, Drivers and School days, with their numbers.

---

## 4. Everyday changes

- **A student leaves:** open the student and tap **Turn off this student**.
  They are taken off every route. You can turn them on again later.
- **A parent should no longer log in:** open the parent and tap **Turn off this parent**.
- **A route is paused:** open the route and tap **Turn off this route**. The driver no longer sees it.
- **A family moves:** open the student, move the home pin (or send a new location link),
  then check the route order.

---

## 5. Privacy: what each person sees

- **Parents** see only their own children, their own home, and the bus **only while a trip
  runs on their child's route**. They never see other children or other homes.
- **Drivers** see the homes on their own routes, and only on the day of the trip.
- **Your school** never sees another school's data.
- Old bus positions are deleted automatically after 30 days.

---

## 6. Help

- Something looks wrong? Pull down to reload, or check that the phone has internet.
- If a driver cannot log in after 5 wrong PINs, they must wait 15 minutes.
- For anything else, contact Rêga Bus.
