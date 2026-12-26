import { adminDb } from "@/lib/licensing/admin-db";
import type { DomainOrder, DomainRecord } from "@/types/domains";
const DOMAINS = "domains"; const ORDERS = "domainOrders";
function firestoreSafe<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T; }
declare global { var __eazytoolDomains: { domains: Map<string, DomainRecord>; orders: Map<string, DomainOrder> } | undefined; }
function demo() { if (!global.__eazytoolDomains) global.__eazytoolDomains = { domains: new Map(), orders: new Map() }; return global.__eazytoolDomains; }
export async function saveDomain(v: DomainRecord) { const safe = firestoreSafe(v); if (adminDb) return adminDb.collection(DOMAINS).doc(safe.id).set(safe, { merge: true }); demo().domains.set(safe.id, safe); }
export async function getDomain(id: string) { if (adminDb) { const s = await adminDb.collection(DOMAINS).doc(id).get(); return s.exists ? s.data() as DomainRecord : null; } return demo().domains.get(id) ?? null; }
export async function getDomainForUser(domain: string, userId: string) { if (adminDb) { const s = await adminDb.collection(DOMAINS).where("domain", "==", domain).where("userId", "==", userId).limit(1).get(); return s.empty ? null : s.docs[0].data() as DomainRecord; } return [...demo().domains.values()].find((v) => v.domain === domain && v.userId === userId) ?? null; }
export async function listDomainsForUser(userId: string) { if (adminDb) { const s = await adminDb.collection(DOMAINS).where("userId", "==", userId).get(); return s.docs.map((d) => d.data() as DomainRecord); } return [...demo().domains.values()].filter((v) => v.userId === userId); }
export async function listDomains() { if (adminDb) { const s = await adminDb.collection(DOMAINS).get(); return s.docs.map((d) => d.data() as DomainRecord); } return [...demo().domains.values()]; }
export async function saveDomainOrder(v: DomainOrder) { const safe = firestoreSafe(v); if (adminDb) return adminDb.collection(ORDERS).doc(safe.id).set(safe, { merge: true }); demo().orders.set(safe.id, safe); }
export async function getDomainOrder(id: string) { if (adminDb) { const s = await adminDb.collection(ORDERS).doc(id).get(); return s.exists ? s.data() as DomainOrder : null; } return demo().orders.get(id) ?? null; }
export async function getDomainOrderByReference(reference: string) { if (adminDb) { const s = await adminDb.collection(ORDERS).where("paystackReference", "==", reference).limit(1).get(); return s.empty ? null : s.docs[0].data() as DomainOrder; } return [...demo().orders.values()].find((v) => v.paystackReference === reference) ?? null; }
export async function claimDomainRegistration(orderId: string, userId: string) { if (adminDb) { const ref = adminDb.collection(ORDERS).doc(orderId); return adminDb.runTransaction(async (tx) => { const snap = await tx.get(ref); if (!snap.exists || snap.data()?.userId !== userId) throw new Error("Domain order not found."); const status = snap.data()?.registrationStatus; if (!["payment_pending", "payment_confirmed"].includes(status)) return false; tx.update(ref, { paymentStatus: "paid", registrationStatus: "registration_pending", updatedAt: new Date().toISOString() }); return true; }); } const order = demo().orders.get(orderId); if (!order || order.userId !== userId) throw new Error("Domain order not found."); if (!["payment_pending", "payment_confirmed"].includes(order.registrationStatus)) return false; demo().orders.set(orderId, { ...order, registrationStatus: "registration_pending", updatedAt: new Date().toISOString() }); return true; }
export async function listDomainOrders() { if (adminDb) { const s = await adminDb.collection(ORDERS).get(); return s.docs.map((d) => d.data() as DomainOrder); } return [...demo().orders.values()]; }

export async function createPaidWalletOrder(order: DomainOrder) {
  if (!adminDb) throw new Error("Domain storage unavailable.");
  const ref = adminDb.collection(ORDERS).doc(order.id);
  return adminDb.runTransaction(async tx => {
    if ((await tx.get(ref)).exists) return false;
    tx.create(ref, firestoreSafe(order));
    return true;
  });
}

export async function domainHistory(userId: string) {
  if (!adminDb) return [];
  const snapshot = await adminDb.collection(ORDERS).where("userId", "==", userId).get();
  return snapshot.docs.map(doc => {
    const { domain, paymentStatus, registrationStatus, updatedAt } = doc.data() as DomainOrder;
    return { domain, paymentStatus, registrationStatus, updatedAt };
  }).filter(item => item.paymentStatus !== "pending")
    .sort((a,b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 20);
}
