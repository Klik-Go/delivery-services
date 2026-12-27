# Open questions and doc conflicts

Agents add items here when a decision is blocked, docs conflict, or the plan could be better. A human answers in place, and the item moves to **Resolved** with the date.

## Open

### Q49. Tool pages 14.2f: what changed when they took the console look (please confirm)
- **Which pages.** The six "More tools" pages from Q40 (Support messages, Low ratings, Invites, System status, Pilot KPIs, Settings) now look like the canvas sections. They **stay under "More tools"** in the rail; Q40's idea of folding them into Reports or Settings is not done, because each has its own permission rule (coordinators keep Support messages and Low ratings). Tell us if any should move or go. **Beta testers** (14.11) keeps its own page and look for now.
- **Headline figures are new.** Each page gets four cards. Support messages: to answer, longest wait (hours), answered, not in the Sheet. Low ratings: to follow up, longest wait, open ratings with a comment, done. Invites: codes made (and batches), used (share of all codes), texted but not used, not used yet (and how many expired). System status: seconds since the background job's last good run, database schedules (and how many failed last time), webhook problems, missed deadlines. Pilot KPIs: orders today, GMV over 7 days, delivery time over 7 days against the 35-minute target, and how many measures meet the business plan over 30 days. Settings: business settings, other switches, switched on, switched off.
- **Pilot KPIs judges a target on the last 30 days**, not today (one day has too few orders). A figure that misses its target is amber, not red; the 14-day table now lists **the newest day first**.
- **Closing a message or a rating** now happens in its details drawer (View → note → Mark as done), not on the list card. The note still needs 3 characters.
- **Invites:** "Create codes" and "Invite the waitlist" are buttons in the page header that open a form; the new codes appear in a box above the list with Copy. Codes get tabs (All, Not used, Texted, Used, Expired), a search and a batch filter. Codes can't be withdrawn yet (no API for it); tell us if you want that.
- **Search, tabs and pages work in the browser** for these pages, because their APIs return the whole list. That is fine at pilot size; if a list grows past a few thousand rows the API should page it like Orders does.
- **Settings:** a search, an "On this page" index on the desk, and the On switch stays a checkbox with the word "On". Rows that are only numbers say **Always on**. "Not saved yet" shows after a change until you press Save.
- **Filipino:** the new `ConsoleTools` strings are a first draft and need a native speaker.

### Q48. Reports 14.2e: scheduled reports, delivery and file formats (please confirm)
- **Six reports**, run now or on a schedule: **Sales summary** (per Manila day: orders, gross, delivery fees, discounts, KlikGo commission, refunds, take rate), **Rider performance** (deliveries, on-time share, late drops, average rating, earnings), **Merchant performance** (orders, gross, average prep time, rejected, cancelled, missed confirmations, rating), **Promo performance** (redemptions, discount given, order value, average order), **Area demand** (orders, delivered, cancelled, riders who delivered, orders per rider, average delivery time) and **Payout statement** (each payout of the weeks in the period). Figures use the same rules as the console screens: orders that never became a sale don't count, commission is known once an order is delivered, refunds count unless they failed. A delivery is **late** when the ride from pickup took longer than the Business settings ride time (30 minutes now).
- **How they are sent: a notice inside KlikGo, no email yet.** The canvas implies email ("Sent to 2 recipients"). No email provider is connected (Q14), so each recipient gets a **push and in-app notice** ("Report ready: …") that opens the schedule, and downloads the file from its drawer. Tell us when an email provider should send the file itself.
- **Recipients are people, and only people who can open Reports** (full admins, and anyone whose role keeps Reports). The canvas's groups ("Ops team, 9 people", "Finance team") became individual people; tell us if you want saved groups. Coordinators can't open Reports, as in 14.2d.
- **When.** Daily, weekly (a day of the week) or monthly (a day **1 to 28**, so every month has it), at a whole hour, Manila time, instead of the canvas's fixed list ("Daily, 7:00 AM", "Weekly, Monday", "Monthly, 1st"). A daily report covers **the day before**, a weekly one **the 7 days before**, a monthly one **the month before**. The background job (every 30 seconds) makes due reports a few at a time; a report that fails is marked **Failed** and the schedule moves on to its next run.
- **Run now** makes a report for the days you pick (up to 366 days, ending today at the latest) straight away and offers the file to download.
- **Delete → Stop.** Stopping a schedule ends it, keeps its past files and history, and can be undone with **Restore** (it needs its name to be free). **Pause** is the form's Status field, like the canvas.
- **Files.** CSV, **Excel** (.xlsx) and **PDF** (A4 landscape). They are kept in a **private** storage bucket for **90 days** and then deleted (the run stays in the history as "File deleted after 90 days"); they are only downloaded through KlikGo, and every download, run, export and schedule change is in the Activity logs. Files are in **English** for now. The PDF's built-in font can't draw ₱, so amounts read "PHP 1,234.50" there (Excel and CSV keep the ₱ format).
- **Two small libraries were added** for this: `fflate` (zip, to write Excel files) and `pdf-lib` (PDF), pinned to exact versions.
- **The canvas's "Export CSV"** downloads the list of scheduled reports. **Pilot KPIs** (the old Reports page) stays at `/admin/kpis`, linked from Reports and the dashboard.
- **Permissions:** viewing, running, downloading and exporting need Reports View; scheduling needs Create; editing and pausing need Edit; stopping and restoring need Delete (so the Reports admin ready-made role from 14.7 has all of them).

### Q47. Beta tester numbers 14.11: the beta list and its switch (please confirm)
- **What is built (your choice, 2026-12-19: "Beta list only").** A new console page, **People and access → Beta testers** (`/admin/beta-testers`, full admins only), lists the customer numbers taking part in the beta. An admin adds a number (typed any common way, with an optional label such as whose number it is) or picks one of the customers who already have an account, and removes numbers. Every add, remove and switch change is in Activity logs with the last four digits of the number.
- **The switch starts off.** "Beta list only" is a row of `feature_flags` (`beta_list_only`), off after the deploy, so nothing changes for anyone until you turn it on. While it is on, the test code (Q20) works only for numbers on the list; anyone else is told "This number isn't on the KlikGo beta list yet. Ask KlikGo to add it." It cannot be turned on while the list is empty. Real texted codes are not affected, and the switch has no effect once SMS is on, because the test code itself switches off then.
- **Before you turn it on, add the numbers already testing.** Customers who have signed in before are listed under "Customers not on the list" with an **Add** button each; any of them you leave off can no longer use the test code once the switch is on.
- **Remove only takes a number off the list.** The customer's account and orders stay, the row is kept as history, and the number can be added again. Deleting a customer's account (the privacy flow) also takes their number off the list.
- **Riders and staff are not listed.** The test code never worked for them; they still need texted codes (or Supabase test numbers, `docs/DEMO.md` §4).

### Q46. Support messages 14.5: Google Sheet setup and other choices (please confirm)
- **What is built (your choice, 2026-12-18: "Built into KlikGo").** Get help is now a form inside the app: a topic, one of the customer's recent orders (picked for them when they tap Get help on an order) and a message of 10 to 1,000 characters. Each message gets a reference like `SUP-7QK2MD`, shows under "Your messages" with Open or Resolved, and lands in the console's new **Support messages** inbox (admins see all; a coordinator sees their own zone's order messages only; general messages go to admins). Staff mark a message done with a note, which is audited.
- **Google Sheet (you set it up).** Each new message is also added as one row to a Google Sheet: received time (Manila), reference, topic, order code, the customer's **first name only**, and the message text. No phone number, surname or address goes to the Sheet. Until both settings are in Vercel the copy is off and the inbox says "Sheet not set up"; a failed copy never loses the message, and the inbox has **Copy to the Sheet again**. Setup:
  1. In Google Cloud (any project), create a **service account** and download its **JSON key**.
  2. Make a Google Sheet, add a header row (`Received (Manila)`, `Reference`, `Topic`, `Order`, `Customer`, `Message`) and **Share** it with the service account's email as **Editor**.
  3. In Vercel, add `GOOGLE_SERVICE_ACCOUNT_JSON` (the whole key file on one line) and `SUPPORT_SHEET_ID` (the Sheet's link or id), optionally `SUPPORT_SHEET_TAB`, then redeploy. The Google Sheets API must be enabled in that Cloud project.
- **Replies happen outside the app.** The inbox shows the customer's name and mobile number so staff can text or call back; there is no in-app reply yet. Tell us if you want replies inside the app (for example as an inbox notification).
- **Sign-in required.** Only signed-in customers can send, so we know who to get back to; signed-out visitors see a sign-in prompt. A customer can send 5 messages an hour.
- **Keeping messages.** Messages are deleted with the customer's account. Rows already copied to the Sheet stay there until you delete them, so your privacy notice should mention the Sheet, and deleted accounts' rows should be cleared by hand. We have not set an automatic purge; tell us how long to keep resolved messages.
- **Your help page.** If `NEXT_PUBLIC_SUPPORT_PAGE_URL` is set, the form links to it ("Visit the KlikGo help page"), which still opens in the in-app web view at `/support/help`.
- **Calls stay off** (Q44), as you asked: "leave it be for now".

### Q45. Admin access 14.2d: custom roles, users and the activity log (please confirm)
- **Custom roles only narrow (your choice, 2026-12-17).** A custom role is built on **Admin** (all areas) or **Coordinator** (one area) and can only switch console sections off, never add rights the base role lacks. The check is central: every `/api/admin/*` route (`API_RULES` in `lib/console-rules.ts`), every console page, the rail and the create / edit / delete buttons. Row-level security in the database stays the outer limit, so a custom role can never reach rows its base role can't. The **built-in roles are read-only** (the code and RLS define them). The **Dashboard and the overview** stay open to everyone who can open the console.
- **Permissions.** The canvas's 52 permissions became **45**: 11 sections × View / Create / Edit / Delete, plus View for Activity logs (a log can't be created, changed or deleted). Tools outside the matrix (Settings, system health, pilot invites) need **full admin**: a custom role never opens them.
- **Deleting a role → archive,** and only when nobody holds it (move them to another role first). Archived roles can be restored. Once created, a role's base (Admin or Coordinator) is fixed.
- **Users: delete → disable.** Disabling suspends the person's profile, so their roles stop working on their next request; their history stays, and **enable** gives access back. Every change needs a reason and lands in the activity log. Two guards: **you can't disable, narrow or remove your own access**, and **the last person with full admin can't be disabled, narrowed or lose the role.**
- **Invites.** "Invited" means an invite was sent to that email and none has been accepted yet. **No email provider is connected,** so the invite and "Resend invite" show a link for the admin to copy and send; resending makes a fresh sign-in link and a new invite row. Tell us when an email provider should send these.
- **Riders** appear in Users (with the last four digits of their number only), but their rider role is managed on the Riders screen, so it can't be removed here.
- **Reset two-step** removes the person's authenticator app; they set up a new one at their next sign-in.
- **Activity logs.** Sign-ins are now logged (`auth.sign_in`, after the authenticator code). Failed sign-ins are logged only for accounts that exist, and the typed email is never stored. The IP address comes from the request. "Level" is worked out from the action: **critical** for a failed payout or a data erasure; **warning** for things that take something away or need a second look (failed sign-ins, disabling someone, removing a role, resetting two-step, archives, pauses, suspensions, rejections, refunds, reversals, setting changes); everything else is **info**.
- **"Admin seats: 50"** on the canvas has no plan limit behind it, so the KPI shows the number of console users instead.
- **Known limit.** The drawer buttons on the older screens (Orders, Sales, Riders, Merchants, Payouts, Tags, Promos) are not hidden for a narrowed role yet; pressing one gets "Your role doesn't include this." from the server. In Users, the drawer may show actions on your own account that the server then refuses.
- **Reports with scheduled reports** come next in 14.2e.

**Owner answer (2026-12-18):** confirmed, with one addition: a **ready-made role for each console module**, so each module has its own controller (for example a Riders admin who controls Riders only, a Merchants admin for Merchants, and so on). Planned as Phase 14.7.

**Built (Phase 14.7, please confirm):**
- **12 ready-made roles, one per section:** Orders admin, Sales admin, Riders admin, Merchants admin, Product tags admin, Promo codes admin, Allowed areas admin, Payouts admin, Users admin, Roles admin, Reports admin and Activity logs admin. Each is built on **Admin** (all areas) with every action in its own section (View, Create, Edit, Delete; Activity logs is View only) and nothing else, so Settings, system health and pilot invites stay with full admins. They are listed under **Built-in** on Roles and permissions, can be given to anyone from the Users screen like a custom role, and **can't be edited, archived or deleted** (the database refuses it too). Custom roles stay as they are. A custom role that was already named like one of these would be renamed "… (custom)"; none exist today as far as we know.
- **Nobody hands out more than they hold (new guard).** Someone with a ready-made or custom role can only give, change or take away access inside their own permissions. So a **Users admin** can invite store staff and other Users admins, and disable or edit people with no more access than theirs, but **can't make anyone a full admin, give another section's role, or change, disable or reset a full admin or coordinator**. A **Roles admin** can only put permissions they hold into a role. Full admins can still do everything. Without this, a Users admin could make themself a full admin. Tell us if you want a Users admin to be able to give any section's role (we'd suggest keeping full admin with full admins either way).
- **Names in Filipino** read "Admin: Mga rider" and so on in the app; please check them with the other new fil strings.

### Q44. Chats and private calls 14.4: calling provider and other choices (please confirm)
- **Calling provider (your decision).** Private calls need a service that bridges two phones through a Klik Go number so neither side sees the other's number. None is connected, so "Call your rider" and "Call the customer" say calls are not switched on yet, and every request is still recorded (without a number). Options to compare: **Twilio**, **Vonage** or **Plivo** (voice APIs; check that each offers Philippine numbers), or a **Philippine provider** with local numbers. Each costs per minute plus a number rental and needs an account in your name, so we have not signed up for any. Once you pick one, we add one adapter behind `ICallBridge` and its keys in Vercel.
- **What is built.** Two chats per order: customer ↔ store (from the moment the order is placed) and customer ↔ rider (once a rider has the job). Only the order's customer, its store team and its rider take part; coordinators and admins can read for support. Chats close 24 hours after the order ends and are deleted 30 days after it closes, or when the account is deleted.
- **Alerts.** A new message sends a push (and, for customers, an inbox entry) with the order code only, never the message text. Chat messages now join the customer inbox, which updates Q42's "Notifications filters" and "Chats tab" items.
- **Not built (no data or rule yet).** Photo messages, the canvas's "item unavailable, swap?" card, typing indicator, read receipts shown to the other side, calls to the store, and calls before a rider is assigned. Tell us which you want next.
- **Phone numbers typed into a chat** are not hidden; tell us if you want them masked.

**Owner answers (2026-12-18):** calling provider **not decided yet**; private calls stay off ("leave it be for now"). **Hide phone numbers typed into a chat: yes** (Phase 14.8). No answer yet on the other unbuilt chat items.

**Built (Phase 14.8), please confirm:**
- **Who sees what.** A phone number in a chat message shows masked to everyone except the person who sent it (the whole store team counts as one sender), for example `0917 ••• ••67`. The sender sees their text as typed, with a small note under it: "Phone number hidden from the other side". The other side sees "Phone number hidden for privacy". The customer's Chats tab preview is masked the same way. Alerts never carried message text, so nothing changes there.
- **What counts as a number.** Mobile numbers written `09…`, `+63…`, `63…` or `9…` (a mobile typed without its leading 0), and landlines with their area code (`(02) 8123 4567`, `045 123 4567`, `+63 2 …`), with spaces, dashes, dots, slashes or brackets between digits, and also when typed against a word (`cp09171234567`, `09171234567po`). The first four digits of a mobile (the network prefix) or the area code of a landline, and the last two digits, stay visible; the 5 digits in between are hidden.
- **Left readable on purpose.** Prices, cash amounts, order codes, plate numbers, dates, addresses, 13-digit payment references, 12-digit numbers, and **local landline numbers typed without their area code** (`8123 4567`), because those look too much like amounts and references. A number spelled out in words, or broken up with other characters (letters or emoji between the digits), is not caught. Tell us if you want local 7- or 8-digit numbers hidden too; some prices and reference numbers would then be hidden as well.
- **Masked when read, not when saved.** The stored message keeps what was typed, so the rule can change later without rewriting messages, and support can still see the original if needed. To make sure the raw text can't be read around the app, the database no longer lets signed-in users read the message text column directly (only the server reads it). This is a database change: it needs your approval of the production database deploy after merge.

### Q43. Admin catalog and coverage 14.2c: canvas actions mapped to the business rules (please confirm)
As in Q41, **nothing is hard-deleted**; each Delete became the reversible action below, with a reason in the activity log.
- **Product tags.** Delete → **archive**: customers stop seeing the tag, but the links to menu items stay, so **restore** brings it back everywhere (the canvas's delete copy said the tag is removed from every product). The type filter is the tab row (All, Cuisine, Dietary, Category, Badge) plus an **Archived** tab. "Tagged products" = menu items with at least one live tag, as a share of all menu items; "added this month" counts from the start of the Manila month. The slug is made from the name when left empty and must be unique.
- **Tagging items.** The database lets store members tag their own items with live tags, but **the merchant menu screen to pick tags is not built** in this PR, and the customer app does not use tags for search or filters yet. Tell us when you want both (merchant menu work and a 14.3 follow-up).
- **Promo codes.** Lists **KlikGo-funded campaign codes** only (referral, stamp-card and store vouchers are made automatically and stay out). Delete → **pause**; a code that has expired, used up its uses or spent its budget cannot be resumed until you extend its end date or raise its limit. The create form has **no Status field**: a code is live from its start day, and pausing is its own action. After creation the **code, discount type and first-orders rule are fixed** (customers may have saved the code); amounts, limits, dates and the area can change, with a reason. The canvas's **Areas** (several) is **one area or all areas**, since a code has a single area today.
- **Promo figures.** "Redemptions today" and "Discount given today" are Manila-day figures for campaign codes; "Promo order value" compares the average order with a campaign code to orders without one over the last 30 days.
- **Allowed areas.** Delete → **pause** (customers there can't order; orders on the way carry on). "Coming soon" = a paused area with a future launch day; pausing clears the launch day. The canvas's **Min. order** column and field are **dropped**: KlikGo has no minimum order, only the small-order fee in each area's fee rules. The **Boundary** filter (drawn boundary vs radius) became the **zone type** (barangay, city, provincial), because every area has both a drawn outline and a maximum radius; the "Live radius" legend is dropped for the same reason. "Riders online" shows online riders of the area's riders.
- **Outlines, fee rules and coordinators** stay on the zone editor, now at **`/admin/zones/manage`** (linked as "Outlines and fee rules" and from each area's drawer). The canvas's "Draw new zone" is the **Add area** dialog, which draws the outline.
- **Coordinators** see their own areas read-only on Allowed areas and cannot open Product tags or Promo codes.
- **Canvas buttons in purple** are built in **action blue** (brief: purple is never a button fill).

### Q42. Customer app 14.3: canvas items without a data source, and other choices (please confirm)
- **Support page URL.** Every "Get help" opens `/support`, an in-app web view of `NEXT_PUBLIC_SUPPORT_PAGE_URL`. It is not set yet, so the app shows "Support page coming soon". Set it in Vercel (https only); its origin is then the only one the CSP lets the app frame. Nothing about the customer or the order is passed to the page.
- **Transactions.** Built from orders, payments and refunds: a **payment** per placed order (pending until paid; a cash order counts as paid once it is delivered), a **refund** per successful refund, and a **reward savings** line when a delivered order had a discount. "Tips" shows payments with a rider tip. Months are Manila months; only completed movements count in the chart. **No statement download** yet (the canvas has "Receipts and statements"): tell us the format you want (PDF per month?).
- **Points, tiers and "Worth ₱124 off".** The canvas shows Klik Go points, Silver/Gold tiers and saved payment methods. KlikGo has **stamps, vouchers and referrals** (Phase 9) and **no saved cards** (PayMongo checkout each time), so Account shows stamps and the referral code instead. Tell us if points/tiers are wanted; that is a new rewards rule in BUSINESS.md.
- **Notifications filters.** "Orders" = every order update; "Account" = everything else (deals are not sent yet). Chat messages join the inbox in 14.4.
- **Chats tab.** The canvas's Chats tab and the rider "Chat" / "Call" buttons wait for 14.4; until then the tab bar keeps Home, Search, Cart, Orders, Account.
- **Language switch.** The Sign in screen has the English / Filipino switch (kept in the `NEXT_LOCALE` cookie for a year). Account → Preferences does not have one yet; tell us if you want it there too.
- **Sign in.** No "Get a call instead": codes go by SMS only (there is no voice-code provider). Tell us if you want one.
- **Search.** "Popular near you" became **"Look in" category chips** (we don't track popular searches yet) and there is **no price filter** (prices sit on dishes, not stores). "Free delivery only" filters the results already loaded.
- **Store page.** No **Save store**, **Share**, **"Popular" badge**, **"Open until 9 PM"** time or store promo strip: none have data today. The large hero photo was dropped (the canvas has none, and it slowed the page past the Lighthouse bar).
- **Cart.** The canvas's **"Prices changed"** notice is shown as "Some items changed since you added them" from the server check (the cart doesn't keep the price you saw). **Utensils** and a **note to the store** are not built: orders have no field for them yet.
- **Checkout and Payment.** Payment methods are listed inline (no **saved methods**; PayMongo asks each time). After a failed online payment the order screen offers **"Try {method} again"** on the same PayMongo page; **"Pay another way"** and **"Switch to cash on delivery"** need a new order endpoint (a placed order can't change its payment method today). The receipt shows order, method and date, not the **PayMongo reference** or a masked wallet number (not on the order view).
- **Orders.** No **"Scheduled for tomorrow"** card (the history has no scheduled time) and **"You rated ★4"** shows as "Rated" (the history knows *that* you rated, not the stars).
- **Add address and Pabili.** "Notify me" outside our area is the existing waitlist form. Pabili keeps a number field for quantity (the list is free text), with ₱500 / ₱1,000 / ₱2,000 quick limits under the item cap; the canvas's "Pabili fee" is our service fee.

**Owner answers (2026-12-18):** Support page: replaced by the in-app support form that copies each message to a Google Sheet (Phase 14.5, Q46). Statement download: **yes, a PDF per month** (Phase 14.9). Points and tiers: **yes, earn and store them from now on, but the owner decides when customers see them**, because tiers need history (Phase 14.10). "Get a call instead" for sign-in codes: **off for now**. Stamps, referral code and no saved cards: confirmed.

**Built (Phase 14.9), please confirm:** Transactions has a **Statements** card with "Download statement" for each of the six months it shows (older months aren't offered, the same window as the screen). The PDF is in **English**, A4 portrait, and amounts read "PHP 1,234.50" (the built-in PDF font can't draw ₱, as in Reports). It shows the month's totals exactly as the screen counts them (paid with tips included, rider tips, refunded, reward savings, and net paid = paid minus refunds), then every movement of the month with its date, order code, store, type, payment method and status; pending and failed ones are listed but not totalled. It carries **no name, phone number or address**. The file is made on request for the signed-in customer and not stored.

**Built (Phase 14.10), please confirm:**
- **Numbers to set.** Suggested until you change them on Settings → Points and tiers: **1 point per ₱10 of items**, **Silver from 500 points**, **Gold from 1,500 points**. Tell us your numbers, and we add the rule to BUSINESS.md.
- **What earns.** Every delivered order earns points on its **item subtotal** (before fees, tip and discounts), rounded down, Pabili orders included. Points are worked out with the rate in force when the job records them.
- **Refunds.** A successful refund takes back points **in proportion to the money refunded** (a ₱175 refund of a ₱350 payment takes back half). Cash orders are refunded by hand outside the app, so they keep their points: take them up with support if needed.
- **Tiers** count all points kept so far (earned minus refunded), with no expiry and no yearly reset. Tell us if tiers should count only the last 12 months.
- **History.** Every order delivered before this release is filled in by the background job in its first minutes after deploy, using the same rule, so the totals match what live earning would have given. The Settings card shows how many past orders are still to record.
- **Hidden until launch.** With **Launch points** off, no customer screen or API shows points (the API answers "not found", and customers can't read the points table directly). Once on, Account shows the tier and points and Rewards shows a points card with the points to the next tier. A change applies within about 10 seconds. Points can't be spent: there is no redemption rule yet.
- **Erased accounts** keep their ledger rows (numbers only, tied to the erased account, never shown).

### Q40. Admin console 14.2a: canvas items without a data source, and other choices (please confirm)
- **"Rider documents expiring"** → **"Rider documents to review"** (pending KYC documents). KYC documents have no expiry date today; if licences should expire, that needs a new column and a reminder job (a follow-up).
- **"Payouts on hold"** = payouts in `failed` state (the payout flow has no separate "hold" yet; 14.2b maps the canvas's "On hold" to it).
- **"Area paused"** = an inactive zone. Zones that never went live count too until 14.2c adds the canvas's "Coming soon" state.
- **Avg. delivery time** = placed → delivered for orders delivered today; **target 30 min** (BUSINESS §13.2's pilot target is 35 min; the canvas says 30). Tell us which one.
- **Gross sales** = subtotal + delivery, service and small-order fees for orders placed today that were not rejected, cancelled or left unpaid (the KPI dashboard's GMV, before tips and discounts).
- **"Short of riders"** (amber) = more than 3 live orders per online rider in an area, or live orders with nobody online.
- **Comparison** is the same hours of the same weekday last week ("vs last Wednesday" at 13:30 means Wednesday 00:00–13:30).
- **"Today's report"** opens the KPI dashboard (admins only) until 14.2d builds Reports. **"Open sales"** on the hour chart comes with the Sales page in 14.2b (done, Q41).
- **Sections that come later** (Sales, Product tags, Roles and permissions, Activity logs) are left out of the rail until their PR. Existing pages the canvas has no slot for (merchant applications, low ratings, settings, pilot invites, system) sit under **"More tools"**; 14.2b–d fold applications into Merchants and the rest into Reports or Settings. Tell us if any of them should go.
- **Global search** finds orders by code, stores and riders by name, and (admins only) staff and promo codes. It never searches customers or phone numbers, to keep personal data out of a box anyone at a desk can type into. Say if coordinators need customer look-up.
- **"Sample data" chip** on the canvas top bar is a canvas artefact and is not built.

**Owner answer (2026-12-18):** delivery time target **35 minutes** (BUSINESS §13.2), editable in the admin console (Phase 14.6). The other items here have no answer yet.

### Q39. Phase 14 redesign: canvas vs BRAND.md conflicts (decisions taken, please confirm)
The owner-approved admin and customer canvases (Jha, 2026-12) go beyond BRAND.md. The brief says the canvases win and BRAND.md is updated; each conflict and the choice made:
- **Radii** 6px controls / 10px panels → **12px / 16px** (canvas cards and inputs).
- **App bar** ink masthead with white text → **white bar with ink text** in light mode (dark bar in dark mode). Hover tints on the bar are now ink at 10%.
- **Wordmark** turmeric Lilita on the ink bar → turmeric fails on a white bar (1.4:1), so the "Klik Go" wordmark uses a new `wordmark` token: **action blue in light, turmeric in dark**. The logo tile itself never changes.
- **Focus ring** action blue → **aura purple `#A855F7`** (≥ 3:1 on every ground in both themes).
- **Headings** Inter → **Space Grotesk**. Lilita stays wordmark-only.
- **Dark mode** "defined, ship light-only" (REDESIGN.md) → **shipped**, opt-in per device; light stays the default.
- **Admin canvas sign-in button** is purple `#9333EA` → built as **action blue**, because the brief says purple is never a button fill.
- **Status colours** retuned to the canvas: seal `#C92A2A` → `#B91C1C`, certified `#16734A` → `#047857`, awaiting `#8A5A00` → `#B45309` (all still AA on their washes).
- **Chart pair**: the brief's purple + indigo fails a colour-blindness check (protan/deutan/tritan ΔE < 25), so charts use **purple + sky** as the brief asks. Sky is `#0284C7` on light, `#7DD3FC` on dark.
- **Browser `theme-color`** stays logo blue `#228BE6` in both themes (unchanged; say if it should follow the theme).
- **Theme choice** is Light / Dark only (no "match my phone" option), as the canvas Appearance setting shows. Tell us if you want a third "System" option.

**Owner answer (2026-12-18):** OK for now. The owner will review the UI/UX after the complete demo.

### Q38. Pabili rules (Phase 13; BUSINESS.md has none, so these are assumptions; please confirm)
- **Off until you switch it on** (Settings → `pabili`). Limits in the same setting: item budget up to **₱1,500**, Pabili fee **₱49** on top of the zone's delivery fee, up to **20** lines, shop within **5 km** of the drop-off and in the same zone.
- **Cash on delivery only**: the item cost is only known at the shop. The customer pays the receipt total plus the fees at the door; the receipt total can never exceed the limit they set (the rider is told to call and leave something out).
- **Rider float**: riders choose how much cash they can spend up front (0 = no Pabili jobs, at most their cash limit). Offers go only to riders whose float covers the budget. Klik Go does not advance cash; if you want a platform float (e.g. a GCash top-up to riders), that is a follow-up.
- **Money**: the item cost never enters the ledger (customer → rider directly); the fees settle like a cash order without a store (no commission). Rider pay uses the same distance rule (shop → drop-off).
- **Not for Pabili (for now)**: promo codes, scheduled orders, reorder and store ratings (the customer rates the rider only). Food-only pilot scope does not hide Pabili; it has its own switch.
- **Receipt photos** are kept like delivery photos (private bucket, opened only through five-minute links by the customer, the rider on the job, the zone coordinator and admins). Tell us if they should be deleted after a set time.
- **Disputes** (wrong item, receipt doesn't match): handled by the coordinator with the receipt photo and a manual refund as in docs/runbooks/REFUND.md.

**Owner answer (2026-12-18):** confirmed, and every limit stays editable in the admin console (labelled fields in Phase 14.6).

### Q37. Pilot launch decisions (Phase 12; please confirm)
- **Invite-only and food-only are switched on by you on launch day** (`invite_only`, `pilot_scope` in Settings), not by the migration, so demo stores and tests keep working until then (docs/LAUNCH.md §4). The cap is 100 customers (BUSINESS §4.2); staff and riders never need a code.
- **Invite codes** are 8 letters and digits without look-alikes, one person each, optional expiry. Waitlist invites go by SMS ("Klik Go: you're invited! Your code is … Order at <domain>/join?code=…"), oldest sign-ups first.
- **Cash refunds are not in the app.** A refund on a cash-on-delivery order is sent by hand (GCash) and noted on the order (docs/runbooks/REFUND.md); the ledger does not record it yet. Fine for a 100-customer pilot; if it happens often, a "manual refund" console action that books `customer_refunds` against `platform_cash` is a small follow-up.
- **KPI definitions** (docs/ARCHITECTURE.md §4m): "retention" on the dashboard is the share of the period's customers who ordered twice or more in it, a proxy for BUSINESS §13.1's 30-day retention until the pilot has enough history. Tell us if you want a different definition.
- **Staging**: a second Supabase project, `STAGING_`-prefixed migration secrets, Vercel previews pointed at it (docs/LAUNCH.md §2). Until it exists, migrations go straight to production after approval, as today.
- **Dry runs and go/no-go** are yours (docs/LAUNCH.md §6–7): three staged days with real food, every runbook rehearsed, zero P0 bugs.

### Q36. Privacy and launch paperwork (Phase 11; needs a lawyer and the owner)
- **Legal text.** `/legal/privacy` and `/legal/terms` are templates marked "for lawyer review" (English, with a Filipino intro). A lawyer should review them, and a translator the Filipino version, before launch. Changing either text: update its date in `LEGAL_VERSIONS` (`packages/types/src/hardening.ts`) so everyone agrees again.
- **Data Protection Officer.** Name one and set the contact in the privacy notice (placeholder now). Register with the National Privacy Commission when processing at scale (BUSINESS §7.2).
- **Retention numbers (decision taken; please confirm):** financial records 10 years (BIR); rider ID files deleted 90 days after a rejection and 365 days after a rider stops riding (setting `kyc_retention`, editable); account deletion keeps orders and payouts but removes the person's details and addresses.
- **Account deletion rules (decision taken; please confirm):** customers and riders delete their own account once nothing is in progress (no active order or delivery, no cash held, nothing still to be paid). Staff accounts are removed by an admin, because store records depend on them.
- **Sentry and PostHog.** Off until `SENTRY_DSN` / `POSTHOG_API_KEY` are set in Vercel. Choose the data region (EU or US), sign each provider's DPA, and add them to the privacy notice's list (already named there). Both receive no names, phone numbers or addresses.
- **Rate limits (decision taken):** 60 changes and 300 reads a minute per signed-in account; 600 reads a minute per network before sign-in (generous because mobile carriers share IPs). Tell us if real traffic hits them (`/admin/system` and the logs show `RATE_LIMITED`).
- **Pilot peak for the load test (assumption):** 60 orders and 600 browsing sessions in the lunch hour; tested at 5× (runbooks/LOAD_TEST.md). Give us better numbers once the waitlist and merchant surveys are in.

### Q35. Before real payouts: tax, payment rules and our numbers (needs a CPA and a lawyer)
- **BIR withholding.** Payments to stores (and possibly riders) may require creditable withholding tax (BIR 2307; e-marketplace rules under RR 16-2023) and monthly/quarterly filings. Payouts today pay the full amount; once a CPA confirms the rate and scope, withholding becomes a ledger line and a statement line.
- **BSP rules.** Collecting customer money and paying stores may make Klik Go a payment aggregator or operator of a payment system (BSP registration), unless PayMongo's marketplace/split features carry that role. A lawyer should confirm before live payouts.
- **Our numbers (please confirm):**
  - Weeks run Monday to Sunday (Manila); settlement Monday, transfers by Friday (docs/BUSINESS.md §5.3).
  - Minimum payout ₱100; smaller amounts carry over (Appendix A mentions a minimum without a figure).
  - Refunds after delivery are Klik Go's cost (`customer_refunds`), not taken from the store's payout. Tell us if stores should bear refunds they caused.
  - Cash a rider still holds is taken from their earnings first; the rest of the cash stays owed until handed in.
- **Owner actions:** stores and riders enter their GCash/Maya/bank account in their payouts page before the first payout; admins mark each transfer with its reference.

### Q32. Console timers and the coaching rule (decision taken; please confirm)
The board colours each live step against a target, amber at 80% and red at 100% (BUILD_PLAN): store confirmation **3 minutes**, cooking **the store's own prep time** (15 if none), pickup **10 minutes** after the food is ready, delivery **30 minutes** after pickup. Riders appear on the coaching list when their average rating is below **3.5** with at least **5** ratings (docs/BUSINESS.md §5.3 gives 3.5 but no minimum). Both are constants in `packages/core/src/ops` today; tell us if you want different numbers or want them editable as settings.

**Owner answer (2026-12-18):** confirmed, and **make them editable in the admin console** (Phase 14.6). The 35-minute whole-order target from Q40 joins them.

### Q33. Editing notification wording (recommendation: keep it in code through the pilot)
BUILD_PLAN lists an English/Filipino template editor in the Phase 8 console; it was moved to Phase 11. Phase 11 is about making the app safe, and an editor that can change every customer's texts at once works against that: it needs per-locale storage, SMS length checks and a review step. Wording lives in code (short, tested to fit one SMS) and changes through a normal PR in minutes. We recommend revisiting after the pilot, when the wording has settled; say if you need it sooner and it becomes its own small phase.

### Q29. Rider pay per job (decision taken; please confirm the numbers)
Riders see their pay before accepting: **₱35 base + ₱10 per started km after the first 2 km** (road distance store → customer, estimated as straight line × 1.3), plus the full tip. The values are in the `dispatch` feature flag (`rider_base_centavos`, `rider_per_km_centavos`, `rider_free_km`) and change without a deploy; the rule itself is `DistancePayRule` (a different rule is a new class). Klik Go keeps the delivery and service fees and the commission and pays the rider from them; on short, cheap orders the platform can make a loss on delivery (the ledger records it). Please confirm or give the pilot numbers.

**Owner answer (2026-12-18):** confirmed (₱35 + ₱10 per km after the first 2 km, plus tips), editable in the admin console. The values already live in the `dispatch` flag; Phase 14.6 gives them labelled fields, and the owner asked whether that is a new module or an existing one: it is the existing **Settings** page.

### Q30. Riders signing in on the hosted app (owner action before rider testing)
Riders sign in with a texted code only: the placeholder code (Q20) is for customers and refuses riders on purpose. Until `SEMAPHORE_API_KEY` is set in Vercel, riders cannot sign in on production. For a demo before SMS is live, add the rider's number in Supabase → Authentication → Phone → **Test phone numbers and OTPs** (number without "+", a 6-digit code), then approve them as a rider (they need a `riders` row with status `active`; approve under `/admin/riders`). Ten ready-made demo riders come from **Actions → Load demo riders**; their numbers and the steps are in `docs/DEMO.md` §4. **Update 2026-12-19 (owner):** the workflow now registers the ten demo numbers as test numbers itself, with one code from the `DEMO_RIDER_TEST_CODE` secret (the owner picks the code; a secret, never written here, because the repository is public), using `SUPABASE_ACCESS_TOKEN`. Remove test numbers before launch.

### Q31. Cash on hand and remittances (done in Phase 10)
Cash collected on delivery is booked as `rider_cash_on_hand` and counts against the rider's cash limit (default ₱3,000), so a rider who keeps cash stops getting cash orders. Riders hand cash in to the coordinator, who records it in **Console → Finance → Cash hand-ins**; that frees their cash limit. Cash still held at the weekly settlement is taken from their earnings. The background jobs now run every 10 seconds (pg_cron → `/api/internal/jobs`); that is ~260k light requests a month on Vercel, which fits the Hobby/Pro limits but is worth watching.

### Q28. Demo data for showing Klik Go — how to load it and run a demo (owner, 2026-11-06)
Owner request: "Fill out all the data needed for a test demo." The hosted database only gets migrations (never the local seed), so demo stores are loaded on purpose with **Actions → Load demo data**.
- **What it adds** (safe to run again; nothing is duplicated):
  - 9 open stores (6 AM–11 PM daily, cash on delivery, normal prices) with full menus and choices:
    Makati: Lutong Bahay ni Lola Ising, Kape at Pandesal Salcedo, Inasal Grill Poblacion.
    San Fernando: Kusinang Kapampangan, Tibok-Tibok at Kakanin, Pancit at Lomi House.
    San Marcelino: Mangga ng Zambales, Pares at Mami ni Mang Lito, Sari-Sari Plus San Marcelino (grocery).
  - Delivery fees for zones with none yet: ₱39 up to 2 km, ₱49 to 4 km, ₱59 beyond (₱69 in San Marcelino), ₱20 small-order fee under ₱150.
  - Promo codes on Home: **DEMOKAIN** (₱50 off ₱300+), **DEMOHATID** (free delivery on ₱200+), **DEMO10** (10% off ₱150+, up to ₱60), valid 90 days.
  - One store owner account (`owner_email`) that manages all 9 stores. Use an inbox you control (a `+demo` alias works, e.g. `you+demo@gmail.com`); nothing is emailed.
- **Run it:** GitHub → Actions → **Load demo data** → Run workflow → action `load`, your `owner_email`, optionally a `store_phone` for the 1-minute texts (needs Semaphore, Q13) → approve the `production` gate. Open the one-time link from the log, set a password, enrol an authenticator app, then delete the run's logs. Needs the same secrets as **Bootstrap first admin** and a deployed migration (`/api/health/ready` = ready).
- **Demo walkthrough (two phones or two browser windows):**
  1. *Store:* sign in at `/auth/staff` with the owner account, open **Orders** (`/merchant/orders`), tap **Turn on sound** (and **Get alerts on this device** if VAPID keys are set, Q25). Use `?store=<id>` or the dashboard to switch stores.
  2. *Customer:* open the app, set the pin in the store's town (e.g. San Fernando), browse, add items, **Checkout** → sign in with any mobile number and the placeholder code (Q20) → landmark, contact number → **Cash on delivery** → **Place order**. Try **DEMOKAIN** on ₱300+.
  3. *Store:* the order appears within 2 seconds with the 3-minute countdown; accept with a prep time, then **Mark ready**. The customer's tracker updates live. Leave one order unaccepted to show the 3-minute auto-cancel (needs the jobs setup in Q25 for the text; the cancel itself always runs).
  4. Riders ("picked up", "delivered") arrive in Phase 7.
- **Remove it:** run the workflow with action `hide`: the stores are suspended and the codes switched off; orders and history stay. Running `load` again brings them back. Fee bands stay (real orders need them too).

### Q25. Order alerts and background jobs in production — owner checklist (Phase 6)
Without these, the board still updates live and in-app messages work, but there are no phone alerts or SLA texts, and refunds a crash left unfinished are not retried.
1. **Background jobs.** Make a random secret (e.g. `openssl rand -hex 32`). Put it in Vercel as `CRON_SECRET`. In Supabase → SQL Editor, run once (replace the two values; they are stored encrypted in Vault and never shown in logs):
   `select vault.create_secret('https://<your production domain>', 'klikgo_app_url');`
   `select vault.create_secret('<the same secret>', 'klikgo_cron_secret');`
   The `app-jobs` job then calls `/api/internal/jobs` every 30 seconds. Check it under Supabase → Integrations → Cron (job runs) and `net._http_response`.
2. **Web Push.** Run `npx web-push generate-vapid-keys` once. In Vercel set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (e.g. `mailto:ops@your-domain`). Keep the keys: changing them turns everyone's alerts off. On iPhone, Web Push works only after "Add to Home Screen".
3. **SLA texts** use the same Semaphore account as sign-in codes (`SEMAPHORE_API_KEY`, Q13). Until it is set they are only logged. Please add each store's phone number (store settings, Phase 8 editor; for now in Supabase `merchants.phone`), because owners sign in by email.

### Q26. Penalty for stores that miss the 3-minute confirmation (decision needed)
docs/BUSINESS.md §5.4 says an unconfirmed order is "auto-cancelled with penalty". Phase 6 cancels it, refunds the customer and records `merchant_timeout` on the order, but charges nothing yet. **Question:** what is the penalty (a fee per miss, a strike count before suspension, a lower ranking in the feed)? Phase 10 (finance) can apply it from these records.

**Owner answer (2026-12-18):** **strikes, no fee during the pilot.** Each `merchant_timeout` counts as a strike against the store (Phase 14.6). The owner confirmed the alert count the same day: **3 missed confirms in 7 days** alerts the coordinator, no automatic suspension (answer below).

**Built (Phase 14.6):** Settings → Stores holds the strike count and window (default **3 in 7 days**, no fee, no automatic suspension). When a run of the confirm timer pushes a store to the count, the zone's coordinators get one alert; the Merchants screen shows each store's missed orders in the window.

**Owner answer (2026-12-18):** **3 missed confirms in 7 days** alerts the coordinator, the default already built. No fee and no automatic suspension during the pilot; the number stays editable in Settings → Stores.

### Q27. Phase 6 timing and Phase 7 hand-off (recorded)
Stores confirm at 60/120/180 seconds as BUILD_PLAN says. Since Phase 7 riders pick up and deliver, so the board's Picked up column fills. Customers can cancel only until the store accepts; after that, support (coordinator/admin) cancels (Phase 8 console).

### Q22. PayMongo account, keys and webhook — owner checklist (Phase 5; later, by owner decision)
Owner 2026-11-06: no PayMongo account yet; launch testing starts with **cash on delivery**. Until these are set, production checkout offers cash on delivery only (online methods are hidden, nothing breaks).
1. Create the PayMongo account (dashboard.paymongo.com). Test keys work at once; live keys need PayMongo's business verification. In **Settings → Payment methods**, make sure GCash, Maya, cards and QR Ph are on.
2. Vercel → Settings → Environment Variables: `PAYMONGO_SECRET_KEY` = the **test** secret key (`sk_test_…`) for Preview; the **live** key (`sk_live_…`) for Production only after you have tested on Preview. Never put either key in chat, code or GitHub issues.
3. PayMongo → **Developers → Webhooks → Add endpoint**: URL `https://<your production domain>/api/webhooks/paymongo`, events `checkout_session.payment.paid` and `payment.refund.updated` (adding `payment.failed` is harmless). Copy the endpoint's signing secret (`whsk_…`) into Vercel as `PAYMONGO_WEBHOOK_SECRET`. Test mode and live mode have separate webhooks and secrets: use the test one for Preview. If Vercel Deployment Protection is on for Preview, PayMongo cannot reach it; use a protection bypass or test on a stable staging domain.
4. GitHub → Settings → Secrets → Actions: add `PAYMONGO_TEST_SECRET_KEY` (the `sk_test_…` key), then run **Actions → PayMongo test mode**. This is the Phase 5 "e2e in PayMongo test mode" check; it can only use a test key.
5. Redeploy, then on Preview: place a GCash order, pay with PayMongo's test page, and check the order turns "Sent to the store". In Supabase, `ledger_entries` for that order should sum to zero.

### Q21. Failed payments and the 15-minute timeout (decision taken; please confirm the minutes)
PayMongo's `payment.failed` event names a payment intent, not the checkout session Klik Go stores, and the customer can still retry on the same session, so Klik Go acknowledges and ignores it. PayMongo sends no event when a session expires. Instead, `pg_cron` cancels any order still awaiting payment after **15 minutes** (PayMongo's own session lasts 30), so a store never sees an unpaid order and the promo is released. If a payment still arrives later, Klik Go refunds it in full automatically and the customer sees it as refunded. **Question:** is 15 minutes right for the pilot? It is one value in `private.cancel_unpaid_orders` (a migration to change).

**Owner answer (2026-12-18):** change to **about 25 minutes**, editable in the admin console (Phase 14.6). 25 minutes stays under PayMongo's 30-minute session, so a late payment is still refunded as described.

**Built (Phase 14.6):** Settings → Unpaid online orders, default **25 minutes**, any value from 5 to 29 (the console refuses 30 or more, and the database clamps to the same range). The customer screens no longer name a number of minutes, since the wait can change.

### Q23. Holding customer payments before paying merchants — legal check (owner)
Online payments go to Klik Go's PayMongo account and are paid out to merchants and riders later (Phase 10). Collecting money on behalf of merchants may bring rules on payment systems and e-money (BSP, Republic Act 11127 National Payment Systems Act), on official receipts and VAT (BIR), and PayMongo's own marketplace terms. This is not legal advice: please ask a Philippine lawyer or accountant before taking live payments, and tell us if payouts should instead go through a PayMongo split/marketplace product (that would be one more `IPaymentGateway`).

### Q24. Promo limits under heavy use (recorded)
Per-customer limits and `max_redemptions` are checked by `PromoService` when the order is placed, not by a database constraint, so two orders placed at the same instant could both use the last redemption. Acceptable for the pilot (small volumes, promos funded by Klik Go); a counter row with a conditional update can close it in Phase 9 (promos).

### Q6. GitHub repository settings — almost done (owner, re-checked 2026-11-05 from screenshots)
Already correct: Actions permissions (Klik-Go + GitHub actions only, no SHA pinning, read-only token, no PR creation), CodeQL on **Advanced setup**, Secret Protection + push protection, Dependabot alerts + security updates, private vulnerability reporting, the `main` ruleset's rules (restrict deletions, require a PR, require status checks, block force pushes, require CodeQL results at High or higher / Errors). Still to do:
1. **The `main` ruleset targets nothing yet.** GitHub shows "This ruleset does not target any resources and will not be applied". Settings → Rules → Rulesets → `main` → **Target branches → Add target → Include default branch** → Save changes. Until then `main` is not protected.
2. In the same ruleset, under **Require status checks to pass → Show additional settings**, make sure these four checks are listed (add them if not): `Lint · typecheck · unit`, `Supabase · build · Cucumber · Playwright`, `Analyze (javascript-typescript)`, `Analyze (actions)`.
3. Settings → Advanced Security → **Dependency graph: On** (Dependabot alerts rely on it).
4. Optional: Settings → General → Pull Requests → tick **Automatically delete head branches**. Allowing merge, squash and rebase merges is fine.

### Q10. How the BFF talks to the database under RLS — partly applied in Phase 2
Phase 2 only needs **server reads of roles** (`PrismaUserRoleRepository`) and **privileged writes** (invites, role grants, rate-limit counters), which use the server connection as proposed. The user-scoped path (`withUserContext`: `set local role authenticated` + `request.jwt.claims` from the verified session, so RLS also applies to the BFF) will land with the first user-owned writes (addresses and menus, Phase 3–4). Objections welcome before then.

### Q12. Supabase's own per-IP limits behind the BFF — hosted project setting (owner)
All auth requests reach Supabase from the BFF's server address, so Supabase's built-in per-IP limits (sign-ins, OTP sends, verifications) count *all* Klik Go users together and could block everyone at once. Klik Go enforces the real per-phone and per-network limits itself. **Action when creating the hosted project:** Authentication → Rate Limits: raise "SMS messages sent", "Sign-ups and sign-ins" and "Token verifications" well above expected peak traffic (e.g. 1000/hour) and keep Klik Go's limits as the guard. Locally `supabase/config.toml` already does this.

### Q13. Hosted Supabase and Vercel settings for auth — owner checklist
When the hosted Supabase project exists (Supabase Pro before taking real orders, BUILD_PLAN §2):
1. **Authentication → Providers → Phone**: enable. SMS provider: any (it is ignored when the hook is on).
2. **Authentication → Hooks → Send SMS hook**: type HTTPS, URL `https://<your-domain>/api/hooks/send-sms`, generate a secret, and put the same value in Vercel as `SEND_SMS_HOOK_SECRET`.
3. **Authentication → Multi-Factor**: enable TOTP (enroll + verify).
4. **Authentication → URL Configuration**: Site URL `https://<your-domain>`; redirect URLs `https://<your-domain>/auth/callback` and your Vercel preview pattern.
5. **Authentication → Policies**: minimum password length 12. **Rate limits**: see Q12.
6. **Vercel env vars** (Production + Preview): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` (pooler), `DIRECT_URL`, `SEND_SMS_HOOK_SECRET`, `SEMAPHORE_API_KEY`, `SEMAPHORE_SENDER_NAME`, `NEXT_PUBLIC_APP_URL`.
7. **Migrations (automatic since Phase 4.1).** In GitHub → Settings → Secrets and variables → Actions, add `SUPABASE_ACCESS_TOKEN` (supabase.com → Account → Access tokens), `SUPABASE_PROJECT_REF` (the project's 20-letter ref, Project Settings → General) and `SUPABASE_DB_PASSWORD` (the database password). Then Actions → **Deploy database migrations** → Run workflow once; after that it runs by itself whenever migrations merge to `main`. Seed data is never pushed. (Done 2026-11-06: all 15 migrations applied to the hosted project.)
   - **Check it worked:** open `https://<your-domain>/api/health/ready`. `"database": "ok"` means the app can reach the database and it has every migration this build needs. `"outdated"` means migrations are missing (run the workflow). `"unreachable"` means the app cannot connect: re-copy `DATABASE_URL` in Vercel from Supabase → Connect → ORMs (Transaction pooler, port 6543) and check the password.
   - 2026-11-05: `PUT /api/location` returned 500 ("Something went wrong") on the deployed site. The zone lookup is the first database query on that screen; the likely cause is a hosted database without the migrations (nothing pushed them before this workflow) or a wrong `DATABASE_URL`. The readiness URL above tells which; Vercel's logs show the full error under the request id the API returns.
   - 2026-11-06 update: with `DATABASE_URL` set to the Transaction pooler string, the deployed app reaches the database, and the logs show the hosted database has **no migration history at all** (`supabase_migrations.schema_migrations` does not exist). So no migration has ever been applied there: running the workflow above is what fixes the address screen. (Readiness wrongly said `unreachable` for this case until the Phase 4.1.1 fix; it now says `outdated`.)
   - The three `SUPABASE_*` values above are **GitHub Actions secrets**, not Vercel variables: the app never reads them. Keep `SUPABASE_ACCESS_TOKEN` out of Vercel (it can manage the whole Supabase account).
   - `DIRECT_URL` is only for the Prisma CLI on a developer machine (Session pooler, port 5432); Vercel needs only `DATABASE_URL` (Transaction pooler, port 6543). Never use the "Direct connection" host on Vercel: it is IPv6-only.
8. **First admin (GitHub Actions, since Phase 4.1.2).** Add two more repository secrets: `SUPABASE_SERVICE_ROLE_KEY` (Project Settings → API Keys → service_role / secret) and `DATABASE_URL` (the same Transaction pooler string as in Vercel). Then Actions → **Bootstrap first admin** → Run workflow, with your email. Open the **one-time link** printed in the "Create the admin and print the one-time link" step straight away (it works once and expires), set a password (12+ characters) and enrol your authenticator app; you land on `/admin`. Then delete that run's logs (run page → ⋯ → Delete all logs), because the link is a credential and the logs are readable by anyone with access to the repository. Running it again for the same email gives a fresh recovery link and never a second admin role. The link needs `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Vercel to work. From a computer instead: `pnpm bootstrap:admin` with `ADMIN_EMAIL`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` and `NEXT_PUBLIC_APP_URL` set.
9. Semaphore: register the sender name (e.g. KLIKGO) and top up credits (every OTP costs money; BUILD_PLAN §2).

### Q14. Email provider for staff invites — later
Invites currently return a one-time link that the admin shares (e.g. Viber). For branded invite and recovery emails, pick a provider (Resend or Postmark free tiers, or Supabase custom SMTP). It plugs in behind a new `IEmailSender` port; no flow changes.

**Owner update (2026-12-18):** still comparing providers. Prices checked 2026-12-18: Resend is free up to 3,000 emails a month (100 a day), $20 a month for 50,000; Postmark gives 100 a month free and $15 a month for 10,000.

### Q15. BUILD_PLAN says applications create `merchants(status=pending)` — recorded conflict (decision taken)
The Phase 3 prompt says the partner form "creates merchants(status=pending)". `merchants.owner_id` is a required link to an account, and an applicant has none yet (staff join by invite only). Phase 3 therefore stores applications in `merchant_applications`; approval creates the merchant (status `active`, closed until the owner opens it), the owner's account and the invite in one transaction. The `pending` merchant status stays for stores that an admin pauses before they are live. Say if you want it the other way round.

### Q16. Gemini for menu import — paid tier still to do (owner)
`GEMINI_API_KEY` is set (free tier, owner 2026-11-05). Remaining:
1. **Before real merchants import menus, enable billing (paid tier).** On the free tier Google may use submitted content to improve its products (BUILD_PLAN §2). Only menu photos are sent, never customer data, but they are still merchants' business data.
2. Check the key is set for both **Production and Preview** in Vercel; `GEMINI_MODEL` is optional (default `gemini-flash-latest`).
3. Never set `MENU_PARSER=fake` in Vercel (ignored on production anyway).

### Q17. Maps — tiles and address search (owner, optional before launch)
Phase 4 status: the pin maps (partner form, customer address) use Leaflet with OpenStreetMap's public tiles (attribution shown), and the tile URL is now an env var.
1. **Tiles.** OpenStreetMap's usage policy is fine for a low-traffic pilot but not for heavy use. Before marketing pushes traffic, pick an OSM-based provider with a free tier (e.g. MapTiler, Stadia) and set `NEXT_PUBLIC_MAP_TILE_URL` in Vercel to its https template (`…/{z}/{x}/{y}.png?key=…`; a browser key restricted to the Klik Go domains). The CSP picks up its origin automatically.
2. **Address search (autocomplete).** Optional. Create a Google Maps Platform key with only **Places API (New)** enabled, restrict it by API (it is used server-side, so no referrer restriction), set a daily quota, and add it to Vercel as `GOOGLE_MAPS_API_KEY`. Until then the search box is hidden and customers use GPS or move the map.
3. Deviation recorded: BUILD_PLAN asks for MapLibre GL; Leaflet is used instead (much smaller on the address screen, raster tiles are enough to drop a pin). See ARCHITECTURE decision log.

### Q18. Default commission
BUILD_PLAN says the default commission comes "from fee_rules", but `fee_rules` only holds delivery, small-order and service fees. The approval form defaults to **20%** (`DEFAULT_COMMISSION_BPS`, Appendix A's example) and the admin can change it per store. If you want a per-zone default, a `commission_default_bps` column on `zones` is a small follow-up.

**Owner answer (2026-12-18):** 20% is fine for now, and the default for new stores should be editable in the admin console (Phase 14.6). Each store keeps its own rate.

### Q20. Placeholder sign-in code while SMS is off (owner decision 2026-11-05; remove before launch)
Owner request: "for customers accept any PH number for the meantime and add a placeholder code to proceed".
- **What it does.** While `PLACEHOLDER_OTP_CODE` is set (and `SEMAPHORE_API_KEY` is not), entering that code signs a customer in with any Philippine mobile number. The server finds or creates the customer's account by phone and signs them in with a fresh random password that is never stored; Supabase issues a normal session. Real texted codes keep working.
- **Safety rails.** Customers only: a number that belongs to a rider or staff member is refused. The usual limits still apply (5 code requests per number per hour, 10 wrong codes per number per 15 minutes, 20 requests per network per hour). The sign-in screens say a test code is needed but never show it. The code is never logged and is not in the repository: CI uses a different test-only value.
- **Owner action to turn it on.** In Vercel → Settings → Environment Variables (Production and Preview), add `PLACEHOLDER_OTP_CODE` with the 6-digit code you chose (the one you gave in chat), then redeploy. It also needs `SUPABASE_SERVICE_ROLE_KEY` (already required for partner approvals), and the **Phone** provider enabled in Supabase → Authentication → Sign In / Providers (Q13 step 1), because the session is a phone sign-in.
- **It switches itself off** as soon as `SEMAPHORE_API_KEY` is set. Before real customers arrive: delete `PLACEHOLDER_OTP_CODE` from Vercel, and treat accounts created during testing as test data.
- **Phone numbers.** Any Philippine mobile is accepted now: +63 then 10 digits starting with 9 (0917, 0991, …) or 8 (Globe 0817, DITO 0895–0898). This part is permanent; phone-number libraries lagged behind new prefixes.

### Q19. Phase 4 library deviations from BUILD_PLAN (decision taken, recorded)
BUILD_PLAN §6 Phase 4 names vaul for the item sheet and next-pwa/Serwist for the service worker. vaul is unmaintained, so the sheet is a native `<dialog>` (focus trap, Esc, backdrop built in). next-pwa and Serwist need webpack plugins while the app builds with Turbopack, so `public/sw.js` is hand-written and versioned. Lighthouse 12+ no longer has a PWA category, so "PWA installable" is checked with Chrome's own installability API in Playwright. No owner action needed.

### Q11. Prisma model names stay snake_case — decision to confirm
`db:pull` keeps the database names (`prisma.orders`, `order.total_centavos`). Renaming to PascalCase/camelCase with `@@map`/`@map` would need a hand-maintained mapping layer that drifts. Repositories map rows to domain objects anyway (CLAUDE.md), so I propose keeping snake_case inside `packages/adapters`/`packages/db` only.

### Q9. Tooling that is not on its newest major yet — follow-up
"Use what is up to date" (Q2) is applied everywhere except where the newest release cannot work yet:
- **TypeScript 6.0.3, not 7.0.** TypeScript 7 is the native (Go) compiler; `typescript-eslint` 8.72 (latest) supports only `<6.1`, so type-aware linting would break. Upgrade when typescript-eslint supports 7.
- **Prisma 7.10.1, not 8.0.** npm's `latest` tag points at `8.0.0-rc.30`, a release candidate; we use the newest stable.
- **lucide-react 1.67.0, not 1.68.0.** 1.68.0 was under a day old, and pnpm 12's `minimumReleaseAge` rejects it. Dependabot (2-day cooldown) will bump it.
- **Prisma 7 prints "Prisma only supports Node.js 20.19+, 22.12+, 24.0+" on Node 26.** Its own `engines` field allows `>=24`; the banner is cosmetic. Recheck on the next Prisma release.
- **Dependabot and pnpm 12:** if Dependabot cannot parse the pnpm 12 lockfile, its PRs will fail to open; then update deps with `pnpm update --latest` in a chore PR.

## Resolved

### Q41. Admin operations 14.2b: canvas actions mapped to the business rules — resolved 2026-12-18
The canvas gives every list Create / Edit / Delete. KlikGo keeps money and order history, so **nothing is hard-deleted**; each Delete became the reversible action below, always with a reason in the activity log.
- **Orders.** Delete → **cancel with a reason** (the state machine decides which statuses can still be cancelled). Edit → **reassign the rider and add a note**: prices, items and addresses are snapshotted when the order is placed, so they are not editable. Create → **manual phone order** for a customer who already has an account and a saved address, **cash on delivery only** (online payment needs the customer's own device). Tell us if you need orders for walk-in people with no account.
- **Orders stage strip.** The canvas's "Picked up" stage is built as **"Ready for pickup"** (food ready, rider not there yet) and **"On the way"** is our `picked_up`. "Finding rider" = accepted, preparing or ready with no rider.
- **Orders live board** moved from `/admin/orders` to **`/admin/orders/live`** (linked from the Orders header); `/admin/orders` is the canvas list.
- **Sales.** No edit (payments are facts). Create = a **ledger adjustment** (credit or charge to a store or rider, ₱1 to ₱100,000, paid or netted with the next weekly payout) or a **refund** through the payment partner for an order paid online. Delete = **reverse** an adjustment (books the opposite adjustment once); sale rows cannot be deleted. The canvas's merchant filter is an **area** filter plus search by store name.
- **Sales figures.** Gross = order total for orders that were not rejected, cancelled or left unpaid; **KlikGo commission** = the store's commission once delivery settled the order (pending orders show "—"); **take rate** = commission ÷ gross.
- **Riders.** Add rider = **someone who already signed in to the rider app** with that number; they join as an applicant and still upload KYC documents (staff never create rider logins). Edit = vehicle, plate and home area (not while carrying an order). Delete → **suspend**. "Documents expiring" → **"Documents to review"** (as in Q40). The KYC queue moved to **`/admin/riders/review`**.
- **Merchants.** Add merchant = a **partner application** entered by an admin, so review, commission and the owner's invite still happen; the **Pending review** tab lists applications (`/admin/merchants` now opens it). Edit = name, category, phone, address and a **commission change with a start date** (orders already placed keep their rate; the commission range is 0–50%). Delete → **suspend** (reactivate from the drawer). The canvas's "Closed today" status = an active store that is not open right now. Owner email shows for applications only (store owners' emails live in Auth, not on the store).
- **Payouts.** Statuses: draft → **Scheduled**, approved → **Processing** (no step sets "approved" yet, so the tab stays empty until a bank-file export exists), paid → **Paid**, failed → **On hold**. Create = **settle a finished week** (one payout per payee, once per week). Edit = **mark paid with the transfer reference** (a paid payout never changes). Delete → **put on hold**: the money goes back to the payee's balance and is paid in the next batch. Only the last four digits of account numbers are shown, and CSV downloads leave them out. "Next batch" = the day after the current Manila week ends.
- **Coordinators** see Orders, Riders and Merchants for their areas (read-only for merchants) and the cash hand-in on `/admin/finance`; Sales and Payouts are admin-only. The week-by-week finance console moved to **`/admin/finance/weekly`** (linked as "Weekly view").
- **Canvas buttons in purple** ("Edit order" and friends) are built in **action blue**, as the brief says purple is never a button fill.

**Owner answer (2026-12-18):** confirmed (nothing is hard-deleted; each Delete is the reversible action above).

### Q34. Rewards numbers and guards — resolved 2026-12-18
- **Stamps:** one per delivered order of **₱150 or more** before fees (so tiny orders can't farm stamps); **10 stamps = one free delivery**. BUSINESS §4.2 gives "every 10th order" but no minimum.
- **Referral reward:** **₱50 off** for both friends after the friend's first **delivered** order (cash orders count once delivered). Rewards are single-use vouchers that last **90 days**, rather than a wallet balance: no new money path, and they show up in Rewards with "Use at checkout".
- **Referral guards:** codes only before a customer's first order; one referral per phone handset (device id); no reward when the first order goes to within **50 m** of the referrer's saved address or past drop-off. Phone numbers are already one per account.
- **Promo abuse:** "once per customer" counts the account, its phone number and the device together. The device id is a random value the app keeps on the phone, stored only as a hash; clearing the browser makes a new one, so it is a deterrent, not proof.
- **First-N-orders promos** (BUILD_PLAN lists "FirstNOrders" as a strategy) are an eligibility rule here, so any discount type can be limited to a customer's first N orders.
- **Rider ratings of customers** are seen by admins and the rider only, never by the customer. Low ratings (2 or less) of anyone open a coordinator ticket.
Tell us if any number should change or become a console setting.

**Owner answer (2026-12-18):** confirmed as built.

### Q8. Pilot zones — resolved 2026-11-05
**Answer: the whole of Makati City, the whole of San Marcelino (Zambales) and the whole of San Fernando (Pampanga).** Migration `20261108100000_launch_zones.sql` adds the three zones (active) with PSA/PSGC 3Q 2026 boundaries (`faeldon/philippines-json-maps`, MIT, checksum verified), simplified to ~5 m. Makati excludes the ten EMBO barangays that the Supreme Court placed under Taguig (the dataset's barangay list agrees; its city outline did not, so the zone is the city outline minus those barangays, ~18.3 km²). Types and maximum delivery radius: Makati and San Fernando are `city` (8 km), San Marcelino is `provincial` (20 km). The seed's stores, riders and customers moved into Makati; the placeholder zone is gone. Fees are still the pilot defaults (₱39 base, ₱10/km) until Phase 5 pricing.

### Q1. Vercel project link — resolved 2026-11-05
The owner linked Vercel project `delivery-services-web` with Root Directory `apps/web`. The preview for Klik-Go/delivery-services#3 (Next 16, Node 26 toolchain, pnpm 12) built and reported **Ready**. If a future deploy fails at install, the original setup notes still apply: Node.js Version 26.x (or 24.x); for pnpm 12 use `ENABLE_EXPERIMENTAL_COREPACK=1` (Node 24) or Install Command `npx pnpm@12.16.1 install --frozen-lockfile`.

### Q2. Dependency versions behind "latest" — resolved 2026-11-05
**Answer: use what is up to date.** Done in the Phase 0.1 PR: Node 26 LTS, pnpm 12, Next.js 16.4 (middleware → `src/proxy.ts`, Turbopack builds), React 19.3, TypeScript 6.0 (see Q9), ESLint 10, Vitest 5, Prisma 7.10 (`prisma.config.ts` + `@prisma/adapter-pg`), Playwright 1.64, Supabase CLI 3, jsdom 30, @types/node 26. Dependabot now proposes major updates too (one PR per package), with a 2-day cooldown.

### Q3. CLAUDE.md already existed — resolved 2026-11-04
Extended in place in Phase 0; nothing was dropped.

### Q4. BUSINESS.md §10.4 rules that BUILD_PLAN overrides — recorded 2026-11-04
Kept for reference so nobody "fixes" them back:
- §10.4.3 "NestJS JWT / phone OTP via Semaphore, not Supabase Auth" → **Supabase Auth** phone OTP with the Send-SMS hook (BUILD_PLAN §2).
- §10.4.3 "All schema changes via Prisma migrations" → **Supabase CLI SQL migrations**, with Prisma mirroring (RLS/PostGIS/pg_cron need SQL).
- §10.4.4 "Realtime subscribe (anon key)" → **private channels with Realtime Authorization**, the user's JWT.
- §10.4.4 "packages/config/tailwind.config.ts" → Tailwind v4 is CSS-first, so tokens are `packages/config/tailwind/tokens.css` (+ `src/tokens.ts`).
- §10.4.5 React Native rules → deferred until the Expo rider app (PWAs first).

### Q5. Branch naming — resolved 2026-11-05
**Answer: use whatever is necessary.** Phase PRs keep the `phase-N-short-name` convention from CLAUDE.md. Follow-ups and fixes may use the agent session branch (e.g. `claude/<session>`) when the environment requires it; the PR title always names the phase.

### Q7. Brand assets — resolved 2026-11-05
**Answer: the KGo logo and colour theme supplied by the owner.** Applied everywhere: blue `#228be6` + yellow `#ffd43b` (Open Color scales), Lilita One display type, outlined production logo, favicon and app icons, `<BrandLogo />`, home page, and docs. See `docs/BRAND.md`. The pilot-zone half of the old Q7 is now Q8.
