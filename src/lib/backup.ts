import { collection, doc, getDoc, getDocs, query, where, type Firestore } from "firebase/firestore";

/** كل مجموعات بيانات الأستاذ (المملوكة بالحقل userId). */
export const USER_COLLECTIONS = [
  "institutions",
  "departments",
  "students",
  "attendances",
  "evaluations",
  "session_evaluations",
  "daily_logs",
  "sports_equipment",
  "timetable_entries",
  "seminars",
] as const;

/**
 * نسخة احتياطية كاملة لبيانات الأستاذ في ملف JSON يُنزَّل على الجهاز.
 * (التقويم التشخيصي لا يُسرد بالاستعلام حسب قواعد الأمان، فيُقرأ بالمعرّف لكل مؤسسة/مستوى.)
 */
export async function downloadBackup(firestore: Firestore, uid: string, diagnosticIds: string[] = []) {
  const data: Record<string, unknown> = {};
  for (const name of USER_COLLECTIONS) {
    const snap = await getDocs(query(collection(firestore, name), where("userId", "==", uid)));
    data[name] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }
  const profile = await getDoc(doc(firestore, "professor_profile", uid));
  data.professor_profile = profile.exists() ? { id: profile.id, ...profile.data() } : null;
  const diag = [];
  for (const id of diagnosticIds) {
    const s = await getDoc(doc(firestore, "diagnostic_evaluations", id));
    if (s.exists()) diag.push({ id: s.id, ...s.data() });
  }
  data.diagnostic_evaluations = diag;

  const payload = JSON.stringify({ app: "ostadi", version: 1, exportedAt: new Date().toISOString(), data }, null, 1);
  const url = URL.createObjectURL(new Blob([payload], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `استاذي-نسخة-احتياطية-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** معرّف مستند التقويم التشخيصي (نفس صيغة صفحة التقويم التشخيصي). */
export const diagnosticDocId = (uid: string, institutionId: string, level: string) => `diag_${uid}_${institutionId}_${level.replace(/\s+/g, "_")}`;
