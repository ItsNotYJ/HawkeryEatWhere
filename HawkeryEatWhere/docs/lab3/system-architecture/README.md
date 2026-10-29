# HawkeryEatWhere system architecture

The architecture diagram shows the deployed components, supporting services, trust boundaries and permitted data flows for HawkeryEatWhere.

It distinguishes public data reads, owner scoped reads, documented limited client writes and protected mutations. Protected wallet, purchase, points, reward, merchant confirmation and progress changes pass through authenticated Cloud Functions. The browser does not directly award points, deduct wallet value, consume vouchers or confirm merchant redemptions.

The atomic commit represents the all or nothing write of the applicable transaction, receipt, wallet event, voucher usage, points event, challenge or trail progress and saved request result.

The diagram intentionally excludes official CDC processing, bank settlement, background notifications, Elderly Mode, native applications and offline synchronisation.

## Editing and export

Open draw.io and choose Insert, Advanced, Mermaid. Paste the contents of `System-Architecture.mmd`. Keep the trust boundary labels and arrow descriptions when adjusting the layout.

Export the final diagram as PDF or PNG. Store the exported artifact in the Lab 3 submission folder and add its accessible link to the System Architecture row in SRS Section 1.5.

Before submission, confirm that all labels remain readable at normal PDF zoom and that no browser arrow directly changes protected Firestore values.
