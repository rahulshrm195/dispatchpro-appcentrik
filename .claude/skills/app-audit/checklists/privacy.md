# Privacy checklist (India, DPDP Act 2023)

Customer names and phone numbers are personal data. The client business is the
**Data Fiduciary**. AppCentrik, which hosts and processes the data for them, is the
**Data Processor**.

- [ ] There's a privacy notice page (`privacy.html`) linked from the login screen. It covers:
  - who is responsible;
  - what is stored (staff accounts, customers, orders, technical data);
  - why;
  - who can see it (only staff of that business, by role; AppCentrik support; Google as host);
  - how long it's kept;
  - rights (see, correct, delete, withdraw consent);
  - a grievance contact;
  - the Data Protection Board;
  - security;
  - changes.
- [ ] Draft it first and get the owner's answers to the [bracketed] blanks: contact, retention, region. Never publish placeholders.
- [ ] The retention it promises is actually implemented. For example, error reports are deleted after 90 days by an automatic purge.
- [ ] No data you don't need: no location, contacts, photos or card details unless the app requires them.
- [ ] Deleting a business: say clearly whether its order data is kept, and offer deletion on written request within the promised time.
- [ ] Recommend a lawyer reviews the notice. Say clearly that it isn't legal advice.
- [ ] The privacy page has its own strict CSP (`script-src 'none'`).
