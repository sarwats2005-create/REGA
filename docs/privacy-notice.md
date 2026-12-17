# Rêga Bus: privacy notice

> **Template.** Replace everything in [BRACKETS] before you give this to a school. The app's own privacy
> page (`/privacy`, in 4 languages) says the same things in short form. If you change the service
> (for example new map provider, new hosting), update both. Have a lawyer in your country review it.

**Last updated:** [DATE]

**Who runs Rêga Bus:** [YOUR NAME OR COMPANY], [CITY], Iraq.
**Contact:** [EMAIL] · [PHONE]

Rêga Bus is a school bus tracking service. Your child's school chose it and decides who is added.
The school is responsible for the data it enters; Rêga Bus stores and processes it for the school.

---

## 1. What we store

| About | What |
|---|---|
| Children | Name, home location (a pin on the map), an optional note about the home, school, route and stop order |
| Parents | Name, mobile number, language, which children they are linked to, when they accepted this notice, phones that turned on alerts |
| Drivers | Name, mobile number, a protected form of the PIN (never the PIN itself) |
| School staff | Name, email |
| Optional fleet devices | School administrators can see bus location, speed, heading, ignition, signal and voltage around the clock, including outside trips. Drivers must receive notice before activation. |
| Trips | When a trip started and ended; bus positions during the trip; pick-up, absent and drop-off records with their time |

We do **not** collect: photos, ID numbers, health information, or the location of parents' phones.

## 2. Who can see what

- **Parents** see only their own child: the child's home pin and status, and the bus **only while a trip
  is running on the child's route**, until their child is dropped off or marked absent. During that time
  they can see where the bus drives and stops. They never see other children's names, homes or stops.
- **Drivers** see the homes on **their own routes, only on the trip day**.
- **School staff** see their own school only. No school can see another school.
- **Rêga Bus (the operator)** can see all data, only to run and support the service.

These rules are enforced in the database itself, not only in the app screens, and are tested
automatically before every change.

## 3. How long we keep it

| Data | Kept |
|---|---|
| Fleet telemetry and trip positions | **30 days**, then deleted automatically |
| Where exactly a stop was marked | 30 days, then removed from the record |
| Pick-up / absent / drop-off records | Until the school deletes the child, or the school's account is deleted |
| Children, parents, drivers, staff | Until the school deletes them, or the school's account is deleted |

## 4. Services that help us

| Service | What it gets | Where |
|---|---|---|
| Supabase (database, logins) | All data above | Servers in Frankfurt, Germany |
| Vercel (runs the app) | Requests to the app | Servers in Frankfurt, Germany |
| Traccar [HOST AND REGION] | Processes vehicle telemetry for equipped buses | [COUNTRY] |
| OpenRouteService (HeiGIT) | Bus position and stop locations **without names**, to estimate arrival times | Germany |
| Google / Apple / your browser's push service | Alert text (your child's name and status) | Their servers |
| [SMS COMPANY] | Parent mobile numbers and login codes | [COUNTRY] |
| OpenFreeMap (map pictures) | Your device's internet address and which map area is shown | [Check their site] |

We never sell data, never show ads, and never use the data for anything other than the school bus service.

## 5. Your choices and rights

- **Parents** must accept this notice before seeing any live information. You can turn phone alerts
  off at any time.
- To **see, correct or delete** your data, contact your school. The school can change or delete it in the
  app, or ask us. You can also contact us at [EMAIL].
- If you think something is wrong, contact us first; you may also contact the authority responsible for
  data protection in your country.

## 6. Security

Logins are protected (SMS code for parents, PIN with lock after 5 wrong tries for drivers, password for staff).
Data is sent encrypted (HTTPS). The live bus channel carries no locations: each parent's phone must ask the
server, which checks permission every time.

## 7. Changes

If we change this notice in an important way, we tell the schools, and parents see the new notice in the app.
