/** حقول البطاقة الفنية للأستاذ مجمّعة حسب الأقسام — تُستعمل في صفحة البطاقة وفي طباعة الدفتر البيداغوجي. */
export const TECHNICAL_CARD_SECTIONS = {
    "معلومات المؤسسة والطباعة": {
        wilaya: "الولاية",
        schoolName: "اسم المدرسة",
        schoolYear: "السنة الدراسية",
    },
    "البيانات الشخصية": {
        lastName: "اللقب",
        firstName: "الإسم",
        dateOfBirth: "تاريخ الميلاد",
        placeOfBirth: "مكان الميلاد",
        maritalStatus: "الحالة العائلية",
        address: "العنوان الشخصي",
        phoneNumber: "رقم الهاتف",
        email: "البريد الإلكتروني",
    },
    "المعلومات الإدارية": {
        rank: "الرتبة",
        title: "الصفة",
        appointmentDate: "تاريخ التعيين",
        confirmationDate: "تاريخ الترسيم",
        grade: "الدرجة",
    },
    "الشهادات والمؤهلات": {
        certificateName: "مسمى الشهادة",
        certificateNumber: "رقم الشهادة",
        specialization: "التخصص",
        issuingInstitution: "المؤسسة المسلمة للشهادة",
        certificationDate: "تاريخ الحصول على الشهادة",
    },
} as const;
