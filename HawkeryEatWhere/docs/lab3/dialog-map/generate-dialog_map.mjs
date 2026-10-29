import fs from "node:fs";
import path from "node:path";

const outputPath = path.join(import.meta.dirname, "HawkeryEatWhere-Dialog-Map.drawio");

const escapeXml = value => String(value)
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;");

const styles = {
  normal: "rounded=1;whiteSpace=wrap;html=1;arcSize=12;fillColor=#FFFDF8;strokeColor=#796A59;fontColor=#29251F;fontSize=14;spacing=8;",
  action: "rounded=1;whiteSpace=wrap;html=1;arcSize=12;fillColor=#FFF4E3;strokeColor=#B93B2D;fontColor=#29251F;fontSize=14;spacing=8;",
  pending: "rounded=1;whiteSpace=wrap;html=1;arcSize=12;fillColor=#FFF2CC;strokeColor=#D6B656;fontColor=#29251F;fontSize=14;spacing=8;",
  success: "rounded=1;whiteSpace=wrap;html=1;arcSize=12;fillColor=#D5E8D4;strokeColor=#2D6647;fontColor=#29251F;fontSize=14;spacing=8;",
  error: "rounded=1;whiteSpace=wrap;html=1;arcSize=12;fillColor=#F8CECC;strokeColor=#B93B2D;fontColor=#29251F;fontSize=14;spacing=8;",
  decision: "rhombus;whiteSpace=wrap;html=1;fillColor=#E8F0F8;strokeColor=#527A9E;fontColor=#29251F;fontSize=14;spacing=8;",
  start: "ellipse;whiteSpace=wrap;html=1;fillColor=#E8F0F8;strokeColor=#527A9E;fontColor=#29251F;fontSize=14;spacing=8;",
  note: "shape=note;whiteSpace=wrap;html=1;fillColor=#F5EEE6;strokeColor=#796A59;fontColor=#29251F;fontSize=13;spacing=8;",
  title: "text;html=1;strokeColor=none;fillColor=none;align=left;verticalAlign=middle;fontStyle=1;fontSize=24;fontColor=#29251F;",
  subtitle: "text;html=1;strokeColor=none;fillColor=none;align=left;verticalAlign=middle;fontStyle=1;fontSize=16;fontColor=#B93B2D;"
};

const edgeStyle = "edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;endArrow=block;endFill=1;strokeColor=#796A59;fontColor=#29251F;fontSize=12;labelBackgroundColor=#FFFDF8;";

function page(name, description) {
  return { name, description, nodes: [], edges: [] };
}

function node(target, id, label, x, y, kind = "normal", width = 220, height = 64) {
  target.nodes.push({ id, label, x, y, kind, width, height });
}

function edge(target, source, destination, label = "") {
  target.edges.push({ source, destination, label });
}

const pages = [];

const auth = page("Account Access", "Registration, sign in and UC-47 password recovery.");
node(auth, "a0", "Open HawkeryEatWhere", 40, 120, "start");
node(auth, "a1", "Choose account action", 310, 110, "decision", 210, 86);
node(auth, "a2", "Enter registration details", 580, 60, "action");
node(auth, "a3", "Validate email, password, confirmation and display name", 850, 60);
node(auth, "a4", "Creating account and preparing profile", 1120, 60, "pending");
node(auth, "a5", "Authenticated application shell", 1390, 60, "success");
node(auth, "a6", "Registration error, protected content remains unavailable", 1120, 180, "error", 220, 78);
node(auth, "b2", "Enter sign in details", 580, 310, "action");
node(auth, "b3", "Authenticating", 850, 310, "pending");
node(auth, "b4", "Authenticated application shell", 1120, 310, "success");
node(auth, "b5", "Sign in error", 850, 430, "error");
node(auth, "p0", "Request password reset", 580, 620, "action");
node(auth, "p1", "Enter recovery email", 850, 620, "action");
node(auth, "p2", "Valid email format", 1120, 610, "decision", 210, 86);
node(auth, "p3", "Show validation error", 1120, 750, "error");
node(auth, "p4", "Submitting recovery request", 1390, 620, "pending");
node(auth, "p5", "Show neutral acknowledgement", 1390, 750, "success");
node(auth, "p6", "Open Firebase recovery link", 1120, 920, "action");
node(auth, "p7", "Link valid and unexpired", 850, 910, "decision", 210, 86);
node(auth, "p8", "Set new password", 580, 920, "action");
node(auth, "p9", "Return to sign in", 310, 920, "success");
node(auth, "p10", "Invalid or expired link, request another email", 850, 1040, "error", 220, 78);
edge(auth, "a0", "a1"); edge(auth, "a1", "a2", "Create account"); edge(auth, "a2", "a3"); edge(auth, "a3", "a4", "Valid"); edge(auth, "a4", "a5", "Success"); edge(auth, "a4", "a6", "Failure"); edge(auth, "a6", "a2", "Correct details");
edge(auth, "a1", "b2", "Sign in"); edge(auth, "b2", "b3"); edge(auth, "b3", "b4", "Success"); edge(auth, "b3", "b5", "Failure"); edge(auth, "b5", "b2", "Retry");
edge(auth, "b2", "p0", "Forgot password"); edge(auth, "p0", "p1"); edge(auth, "p1", "p2"); edge(auth, "p2", "p4", "Yes"); edge(auth, "p2", "p3", "No"); edge(auth, "p3", "p1"); edge(auth, "p4", "p5"); edge(auth, "p5", "p6", "Email link"); edge(auth, "p6", "p7"); edge(auth, "p7", "p8", "Yes"); edge(auth, "p8", "p9"); edge(auth, "p7", "p10", "No"); edge(auth, "p10", "p0");
pages.push(auth);

const discovery = page("Discovery and Directions", "Current date discovery, source availability, scheduled closures and OneMap routing.");
node(discovery, "d0", "Home", 40, 110, "start");
node(discovery, "d1", "Open discovery", 300, 110, "action");
node(discovery, "d2", "Request device location when permitted", 560, 110, "pending");
node(discovery, "d3", "Location available", 820, 100, "decision", 210, 86);
node(discovery, "d4", "Use device origin", 1080, 60, "success");
node(discovery, "d5", "Use identified fallback origin", 1080, 180, "normal");
node(discovery, "d6", "Load independent discovery sources", 1340, 110, "pending");
node(discovery, "d7", "Show combined results ordered by distance", 300, 330, "success", 230, 78);
node(discovery, "d8", "Show partial results and unavailable source", 570, 330, "normal", 230, 78);
node(discovery, "d9", "No source available, show Retry", 840, 330, "error", 230, 78);
node(discovery, "d10", "Enter text query or change category, radius or availability", 300, 510, "action", 230, 86);
node(discovery, "d11", "Update filtered results, distance origin unchanged", 570, 510, "success", 230, 86);
node(discovery, "d12", "Select supported location", 840, 510, "action");
node(discovery, "d13", "Show details, source timestamps and scheduled availability", 1100, 500, "normal", 240, 90);
node(discovery, "d14", "Request directions", 300, 750, "action");
node(discovery, "d15", "Confirmed applicable closure", 570, 740, "decision", 210, 86);
node(discovery, "d16", "Warn location is scheduled closed", 830, 680, "error", 230, 78);
node(discovery, "d17", "Choose original, alternative or cancel", 1100, 670, "decision", 220, 96);
node(discovery, "d18", "Select open alternative", 1370, 600, "action");
node(discovery, "d19", "Continue to original destination", 1370, 730, "action");
node(discovery, "d20", "Cancel directions", 1370, 860, "normal");
node(discovery, "d21", "Choose Walk, Cycle or Drive and optional postal origin", 570, 930, "action", 240, 90);
node(discovery, "d22", "Request OneMap route", 860, 940, "pending");
node(discovery, "d23", "Display route, distance, duration and instructions", 1120, 930, "success", 240, 90);
node(discovery, "d24", "Routing error or forty five second deadline, show Retry", 1120, 1060, "error", 240, 82);
edge(discovery, "d0", "d1"); edge(discovery, "d1", "d2"); edge(discovery, "d2", "d3"); edge(discovery, "d3", "d4", "Yes"); edge(discovery, "d3", "d5", "No"); edge(discovery, "d4", "d6"); edge(discovery, "d5", "d6");
edge(discovery, "d6", "d7", "All usable"); edge(discovery, "d6", "d8", "Partial"); edge(discovery, "d6", "d9", "Unavailable or thirty seconds"); edge(discovery, "d9", "d6", "Retry"); edge(discovery, "d7", "d10"); edge(discovery, "d8", "d10"); edge(discovery, "d10", "d11"); edge(discovery, "d11", "d12"); edge(discovery, "d12", "d13");
edge(discovery, "d13", "d14"); edge(discovery, "d14", "d15"); edge(discovery, "d15", "d16", "Yes"); edge(discovery, "d15", "d21", "No or unavailable"); edge(discovery, "d16", "d17"); edge(discovery, "d17", "d18", "Alternative"); edge(discovery, "d17", "d19", "Original"); edge(discovery, "d17", "d20", "Cancel"); edge(discovery, "d18", "d21"); edge(discovery, "d19", "d21"); edge(discovery, "d21", "d22"); edge(discovery, "d22", "d23", "Success"); edge(discovery, "d22", "d24", "Failure or deadline"); edge(discovery, "d24", "d21", "Retry");
pages.push(discovery);

const purchase = page("Simulated Purchase and Receipt", "UC-17 to UC-23, including definitive and uncertain outcomes.");
node(purchase, "q0", "Home, open Scan QR", 40, 100, "start");
node(purchase, "q1", "Request camera permission", 300, 100, "pending");
node(purchase, "q2", "Camera available within twenty seconds", 560, 90, "decision", 220, 90);
node(purchase, "q3", "Return Home with camera warning", 820, 40, "error", 230, 78);
node(purchase, "q4", "Scan merchant QR", 820, 170, "action");
node(purchase, "q5", "Payload valid and merchant enabled", 1080, 160, "decision", 220, 90);
node(purchase, "q6", "Show invalid merchant error", 1340, 80, "error");
node(purchase, "q7", "Show merchant and enter amount", 1340, 210, "action", 230, 78);
node(purchase, "q8", "Amount valid", 1080, 350, "decision", 210, 86);
node(purchase, "q9", "Show amount validation error", 1340, 350, "error");
node(purchase, "q10", "Select General reward voucher first, then CDC, other method or cash remainder", 780, 500, "action", 260, 100);
node(purchase, "q11", "Allocation equals original amount", 1080, 500, "decision", 220, 90);
node(purchase, "q12", "Show allocation error", 1340, 500, "error");
node(purchase, "q13", "Review merchant, amount, allocation and points estimate", 500, 690, "normal", 250, 90);
node(purchase, "q14", "Slide to confirm", 800, 700, "action");
node(purchase, "q15", "Committing protected transaction", 1060, 700, "pending", 230, 78);
node(purchase, "q16", "Purchase committed, show digital receipt", 1340, 650, "success", 240, 84);
node(purchase, "q17", "Definitive rejection, no values changed", 1340, 790, "error", 240, 84);
node(purchase, "q18", "Communication timeout, outcome uncertain", 800, 900, "pending", 240, 84);
node(purchase, "q19", "Reconcile using the same request identifier", 1080, 900, "action", 240, 84);
node(purchase, "q20", "Return saved result without duplicate commit", 1340, 920, "success", 240, 84);
node(purchase, "q21", "Cancel before submission, no transaction created", 500, 840, "normal", 250, 84);
edge(purchase, "q0", "q1"); edge(purchase, "q1", "q2"); edge(purchase, "q2", "q3", "No"); edge(purchase, "q2", "q4", "Yes"); edge(purchase, "q4", "q5"); edge(purchase, "q5", "q6", "No"); edge(purchase, "q5", "q7", "Yes"); edge(purchase, "q7", "q8"); edge(purchase, "q8", "q9", "No"); edge(purchase, "q9", "q7", "Correct"); edge(purchase, "q8", "q10", "Yes"); edge(purchase, "q10", "q11"); edge(purchase, "q11", "q12", "No"); edge(purchase, "q12", "q10", "Correct"); edge(purchase, "q11", "q13", "Yes"); edge(purchase, "q13", "q14"); edge(purchase, "q13", "q21", "Cancel"); edge(purchase, "q14", "q15"); edge(purchase, "q15", "q16", "Committed"); edge(purchase, "q15", "q17", "Rejected"); edge(purchase, "q15", "q18", "Timeout"); edge(purchase, "q18", "q19"); edge(purchase, "q19", "q20");
pages.push(purchase);

const wallet = page("CDC Wallet and Payment Preference", "Wallet linking, history, unlinking and UC-46 default payment method.");
node(wallet, "w0", "Open CDC Wallet", 40, 100, "start");
node(wallet, "w1", "Wallet linked", 300, 90, "decision", 210, 86);
node(wallet, "w2", "Show consent and simulated wallet explanation", 560, 40, "action", 240, 84);
node(wallet, "w3", "Confirm first link or relink", 840, 40, "action");
node(wallet, "w4", "Linking wallet", 1100, 40, "pending");
node(wallet, "w5", "Show General and Supermarket balances and expiry", 1360, 80, "success", 240, 90);
node(wallet, "w6", "Link failed, show Retry", 1100, 170, "error");
node(wallet, "w7", "Select category and date range", 300, 330, "action");
node(wallet, "w8", "Show wallet event history", 560, 330, "success");
node(wallet, "w9", "Show empty or unavailable state", 840, 330, "normal", 230, 78);
node(wallet, "w10", "Request unlink", 300, 520, "action");
node(wallet, "w11", "Confirm unlink", 560, 510, "decision", 210, 86);
node(wallet, "w12", "Unlinking", 840, 500, "pending");
node(wallet, "w13", "Wallet unlinked, records and value preserved", 1100, 500, "success", 240, 84);
node(wallet, "w14", "Return without change", 840, 620, "normal");
node(wallet, "m0", "Open General Wallet", 40, 800, "start");
node(wallet, "m1", "Read saved default method", 300, 800, "pending");
node(wallet, "m2", "Display saved method or no preference", 560, 760, "normal", 230, 78);
node(wallet, "m3", "Preference unavailable, manual checkout remains usable", 560, 900, "error", 240, 84);
node(wallet, "m4", "Choose supported method", 840, 780, "action");
node(wallet, "m5", "Saving preference", 1100, 780, "pending");
node(wallet, "m6", "Preference saved", 1360, 740, "success");
node(wallet, "m7", "Save failed, show Retry", 1360, 880, "error");
edge(wallet, "w0", "w1"); edge(wallet, "w1", "w5", "Yes"); edge(wallet, "w1", "w2", "No"); edge(wallet, "w2", "w3"); edge(wallet, "w3", "w4"); edge(wallet, "w4", "w5", "Success"); edge(wallet, "w4", "w6", "Failure"); edge(wallet, "w6", "w3", "Retry"); edge(wallet, "w5", "w7"); edge(wallet, "w7", "w8", "Results"); edge(wallet, "w7", "w9", "Empty or error"); edge(wallet, "w5", "w10"); edge(wallet, "w10", "w11"); edge(wallet, "w11", "w12", "Confirm"); edge(wallet, "w11", "w14", "Cancel"); edge(wallet, "w12", "w13");
edge(wallet, "m0", "m1"); edge(wallet, "m1", "m2", "Available"); edge(wallet, "m1", "m3", "Unavailable"); edge(wallet, "m2", "m4"); edge(wallet, "m3", "m4"); edge(wallet, "m4", "m5"); edge(wallet, "m5", "m6", "Success"); edge(wallet, "m5", "m7", "Failure"); edge(wallet, "m7", "m4", "Retry");
pages.push(wallet);

const qr = page("QR Authorization and Merchant Redemption", "Customer authorization lifetimes and explicit merchant confirmation.");
node(qr, "c0", "CDC Wallet, request QR authorization", 40, 100, "start");
node(qr, "c1", "Enter exact amount and category", 300, 100, "action");
node(qr, "c2", "Create opaque sixty second authorization", 560, 100, "pending", 230, 78);
node(qr, "c3", "Display CDC QR and remaining lifetime", 840, 100, "success", 230, 78);
node(qr, "c4", "Customer action or authorization state", 1110, 90, "decision", 220, 90);
node(qr, "c5", "Expired or cancelled", 1370, 40, "error");
node(qr, "c6", "Replace code, old code becomes invalid", 1370, 170, "action", 230, 78);
node(qr, "r0", "Reward Wallet, select available Supermarket voucher", 40, 330, "start", 240, 84);
node(qr, "r1", "Create opaque 180 second authorization", 320, 330, "pending", 230, 78);
node(qr, "r2", "Display reward QR and remaining lifetime", 590, 330, "success", 230, 78);
node(qr, "r3", "Voucher remains unused until merchant confirms", 860, 330, "note", 240, 84);
node(qr, "x0", "Authorized merchant opens redemption mode", 40, 590, "start", 240, 78);
node(qr, "x1", "Verify identity, enabled account and trusted claim", 320, 580, "pending", 250, 90);
node(qr, "x2", "Scan QR or enter token manually", 610, 590, "action");
node(qr, "x3", "Inspect authorization without changing value", 870, 580, "pending", 240, 84);
node(qr, "x4", "Authorization valid", 1150, 580, "decision", 210, 86);
node(qr, "x5", "Reject unauthorized, expired, replaced or cancelled token", 1390, 520, "error", 240, 90);
node(qr, "x6", "Show exact redemption preview", 1390, 660, "normal");
node(qr, "x7", "Merchant explicitly confirms", 1150, 800, "action");
node(qr, "x8", "Committing redemption once", 870, 800, "pending");
node(qr, "x9", "Confirmed transaction, receipt and authoritative state", 590, 780, "success", 250, 90);
node(qr, "x10", "Submitted outcome uncertain, reconcile original request", 590, 920, "pending", 250, 90);
node(qr, "x11", "Definitive rejection, no deduction or voucher use", 870, 960, "error", 250, 90);
edge(qr, "c0", "c1"); edge(qr, "c1", "c2"); edge(qr, "c2", "c3"); edge(qr, "c3", "c4"); edge(qr, "c4", "x2", "Scanned"); edge(qr, "c4", "c5", "Expire or cancel"); edge(qr, "c4", "c6", "Replace"); edge(qr, "c6", "c2");
edge(qr, "r0", "r1"); edge(qr, "r1", "r2"); edge(qr, "r2", "r3"); edge(qr, "r3", "x2", "Merchant scans");
edge(qr, "x0", "x1"); edge(qr, "x1", "x2", "Authorized"); edge(qr, "x1", "x5", "Rejected"); edge(qr, "x2", "x3"); edge(qr, "x3", "x4"); edge(qr, "x4", "x5", "No"); edge(qr, "x4", "x6", "Yes"); edge(qr, "x6", "x7"); edge(qr, "x7", "x8"); edge(qr, "x8", "x9", "Committed"); edge(qr, "x8", "x10", "Timeout"); edge(qr, "x8", "x11", "Rejected"); edge(qr, "x10", "x9", "Saved result");
pages.push(qr);

const loyalty = page("Loyalty, Challenges and Rewards", "Points, annual tier progress, challenges, streaks and protected reward redemption.");
node(loyalty, "l0", "Open loyalty area", 40, 100, "start");
node(loyalty, "l1", "Load points, annual earnings, history, badges and streak", 300, 90, "pending", 250, 90);
node(loyalty, "l2", "Show current balance, tier and newest history", 590, 60, "success", 240, 84);
node(loyalty, "l3", "Show unavailable state and Retry", 590, 190, "error", 230, 78);
node(loyalty, "l4", "Apply Singapore annual points boundary", 860, 60, "note", 240, 78);
node(loyalty, "c0", "Browse challenges", 40, 380, "action");
node(loyalty, "c1", "Show progress, missing progress is not zero", 300, 370, "normal", 240, 84);
node(loyalty, "c2", "Select challenge", 580, 380, "action");
node(loyalty, "c3", "Joining required", 840, 370, "decision", 210, 86);
node(loyalty, "c4", "Join challenge", 1090, 320, "action");
node(loyalty, "c5", "Record eligible activity once", 1090, 450, "pending");
node(loyalty, "c6", "Completed before expiry", 1350, 440, "decision", 210, 86);
node(loyalty, "c7", "Award once and show badge or points", 1350, 570, "success", 240, 84);
node(loyalty, "c8", "Expired or incomplete", 1090, 590, "normal");
node(loyalty, "s0", "Qualifying activity converted to Singapore calendar date", 300, 600, "note", 250, 84);
node(loyalty, "s1", "Count at most one qualifying activity for the date", 580, 600, "success", 250, 84);
node(loyalty, "r0", "Browse rewards", 40, 820, "action");
node(loyalty, "r1", "Select reward and view details", 300, 820, "action");
node(loyalty, "r2", "Displayed eligibility", 560, 810, "decision", 210, 86);
node(loyalty, "r3", "Confirm redemption", 820, 820, "action");
node(loyalty, "r4", "Authoritative validation and protected commit", 1080, 810, "pending", 250, 90);
node(loyalty, "r5", "Voucher issued, points deducted and event saved", 1370, 760, "success", 240, 90);
node(loyalty, "r6", "Rejected, no value changed", 1370, 900, "error");
node(loyalty, "r7", "Outcome uncertain, reconcile same request", 1080, 980, "pending", 250, 84);
edge(loyalty, "l0", "l1"); edge(loyalty, "l1", "l2", "Success"); edge(loyalty, "l1", "l3", "Failure"); edge(loyalty, "l3", "l1", "Retry"); edge(loyalty, "l2", "l4");
edge(loyalty, "c0", "c1"); edge(loyalty, "c1", "c2"); edge(loyalty, "c2", "c3"); edge(loyalty, "c3", "c4", "Yes"); edge(loyalty, "c3", "c5", "No"); edge(loyalty, "c4", "c5"); edge(loyalty, "c5", "c6"); edge(loyalty, "c6", "c7", "Yes"); edge(loyalty, "c6", "c8", "No"); edge(loyalty, "c5", "s0"); edge(loyalty, "s0", "s1");
edge(loyalty, "r0", "r1"); edge(loyalty, "r1", "r2"); edge(loyalty, "r2", "r3", "Eligible"); edge(loyalty, "r2", "r6", "Not eligible"); edge(loyalty, "r3", "r4"); edge(loyalty, "r4", "r5", "Committed"); edge(loyalty, "r4", "r6", "Rejected"); edge(loyalty, "r4", "r7", "Timeout"); edge(loyalty, "r7", "r5", "Saved result");
pages.push(loyalty);

const trails = page("Trails and Favourites", "Trail lifecycle, stop completion and favourite location management.");
node(trails, "t0", "Browse Hawker Trails", 40, 80, "start");
node(trails, "t1", "Apply area, difficulty or status filters", 300, 80, "action", 230, 78);
node(trails, "t2", "View trail details and ordered stops", 570, 80, "normal", 230, 78);
node(trails, "t3", "Start trail", 840, 80, "action");
node(trails, "t4", "Another trail active or paused", 1100, 70, "decision", 220, 90);
node(trails, "t5", "Show conflict and existing trail", 1370, 20, "error");
node(trails, "t6", "Create active participation", 1370, 150, "success");
node(trails, "t7", "Choose route mode and view current stop", 300, 300, "action", 240, 84);
node(trails, "t8", "Complete stop by location or qualifying purchase", 580, 290, "decision", 230, 96);
node(trails, "t9", "Request current device location", 850, 240, "pending");
node(trails, "t10", "Within configured radius", 1110, 230, "decision", 210, 86);
node(trails, "t11", "Location unavailable or outside radius", 1370, 220, "error", 230, 78);
node(trails, "t12", "Eligible simulated purchase committed", 850, 380, "pending", 230, 78);
node(trails, "t13", "Commit stop once and retain rewarded stop identifier", 1110, 380, "pending", 250, 90);
node(trails, "t14", "Update progress and next stop", 1390, 370, "success");
node(trails, "t15", "All stops completed", 1110, 520, "decision", 210, 86);
node(trails, "t16", "Trail completed", 1380, 520, "success");
node(trails, "t17", "Pause or resume trail", 300, 540, "action");
node(trails, "t18", "Request abandonment", 570, 540, "action");
node(trails, "t19", "Confirm abandonment", 830, 530, "decision", 210, 86);
node(trails, "t20", "Abandoned, eligible restart retains rewarded stop IDs", 570, 680, "success", 250, 90);
node(trails, "f0", "Home or Search location details", 40, 860, "start", 230, 78);
node(trails, "f1", "Add or remove favourite", 310, 860, "action");
node(trails, "f2", "Saving owner reference", 570, 860, "pending");
node(trails, "f3", "Favourite updated, duplicate add keeps saved time", 840, 820, "success", 250, 90);
node(trails, "f4", "Update failed, show Retry", 840, 950, "error");
node(trails, "f5", "Open favourites", 1110, 860, "action");
node(trails, "f6", "Show list, empty state or unresolved public details while preserving reference", 1370, 840, "normal", 250, 100);
edge(trails, "t0", "t1"); edge(trails, "t1", "t2"); edge(trails, "t2", "t3"); edge(trails, "t3", "t4"); edge(trails, "t4", "t5", "Yes"); edge(trails, "t4", "t6", "No"); edge(trails, "t6", "t7"); edge(trails, "t7", "t8"); edge(trails, "t8", "t9", "Location"); edge(trails, "t9", "t10"); edge(trails, "t10", "t11", "No"); edge(trails, "t10", "t13", "Yes"); edge(trails, "t8", "t12", "Purchase"); edge(trails, "t12", "t13"); edge(trails, "t13", "t14"); edge(trails, "t14", "t15"); edge(trails, "t15", "t16", "Yes"); edge(trails, "t15", "t7", "No"); edge(trails, "t7", "t17"); edge(trails, "t7", "t18"); edge(trails, "t18", "t19"); edge(trails, "t19", "t20", "Confirm"); edge(trails, "t19", "t7", "Cancel"); edge(trails, "t20", "t3", "Eligible restart");
edge(trails, "f0", "f1"); edge(trails, "f1", "f2"); edge(trails, "f2", "f3", "Success"); edge(trails, "f2", "f4", "Failure"); edge(trails, "f4", "f1", "Retry"); edge(trails, "f3", "f5"); edge(trails, "f5", "f6");
pages.push(trails);

function renderPage(target) {
  const cells = [
    '<mxCell id="0"/>',
    '<mxCell id="1" parent="0"/>',
    `<mxCell id="title" value="${escapeXml(target.name)}" style="${styles.title}" vertex="1" parent="1"><mxGeometry x="40" y="20" width="1000" height="40" as="geometry"/></mxCell>`,
    `<mxCell id="description" value="${escapeXml(target.description)}" style="${styles.subtitle}" vertex="1" parent="1"><mxGeometry x="40" y="60" width="1450" height="32" as="geometry"/></mxCell>`,
    `<mxCell id="legend" value="${escapeXml("Blue start or decision. Cream user action. Yellow pending. Green confirmed success. Red error or rejection.")}" style="${styles.note}" vertex="1" parent="1"><mxGeometry x="1190" y="15" width="410" height="70" as="geometry"/></mxCell>`
  ];

  for (const item of target.nodes) {
    cells.push(`<mxCell id="${item.id}" value="${escapeXml(item.label)}" style="${styles[item.kind]}" vertex="1" parent="1"><mxGeometry x="${item.x}" y="${item.y}" width="${item.width}" height="${item.height}" as="geometry"/></mxCell>`);
  }

  target.edges.forEach((item, index) => {
    cells.push(`<mxCell id="edge${index}" value="${escapeXml(item.label)}" style="${edgeStyle}" edge="1" parent="1" source="${item.source}" target="${item.destination}"><mxGeometry relative="1" as="geometry"/></mxCell>`);
  });

  return `<diagram id="${escapeXml(target.name.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-"))}" name="${escapeXml(target.name)}"><mxGraphModel dx="1600" dy="1100" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1654" pageHeight="1169" math="0" shadow="0"><root>${cells.join("")}</root></mxGraphModel></diagram>`;
}

const documentXml = `<mxfile host="app.diagrams.net" modified="2026-10-29T00:00:00.000Z" agent="Codex" version="24.7.17" pages="${pages.length}">${pages.map(renderPage).join("")}</mxfile>`;
fs.writeFileSync(outputPath, documentXml, "utf8");
console.log(outputPath);
