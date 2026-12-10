// إعدادات "وين مقطوعة؟"
// بس تعمل مشروع Supabase، حط الرابط والمفتاح العام (anon key) هون.
// إذا تركتهن فاضيين، التطبيق بيشتغل "تجريبي" والداتا بتضل على الجهاز بس.
window.WM_CONFIG = {
  SUPABASE_URL: "https://dpvzzkhbsicbkjaazjjd.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_q1yTvb9M8pnXYER30y1-BQ_EpuKTJlx",

  // كل قديش ثانية منحدّث الخريطة
  REFRESH_SECONDS: 30,

  // النقطة بتبهت إذا ما حدا كبس عليها هالمدة (بالساعات)، وبتختفي بعد MAX
  FADE_AFTER_HOURS: 3,
  HIDE_AFTER_HOURS: 6,
  JAM_HOURS: 2, // الزحمة بتختفي بعد ساعتين
  // "انفتحت" بتضل ظاهرة خضرا هالمدة بعدين بتختفي
  OPEN_VISIBLE_HOURS: 2,

  // الإعلان: إذا ما في معلن، بيطلع "إعلانك هون" مع رابط واتساب
  AD: {
    active: false,
    text: "",
    image: "",
    link: ""
  },
  // صفحات التواصل (فاضي = ما بيبيّن)
  SOCIAL: {
    facebook: "https://www.facebook.com/profile.php?id=61597523035735",
    instagram: "https://www.instagram.com/ween.wamdah.ca/",
    telegram: "https://t.me/ween_wamdah_ca"
  },
  // رقم الواتساب يلي بيتواصلوا عليه المعلنين (بالصيغة الدولية بلا +)، مثلاً 9617xxxxxx
  SHOW_AD_STATS: false, // أرقام المستخدمين بصفحة "أعلن معنا" (منفعّلها لما تكبر الأعداد)
  ADS_WHATSAPP: "96181571456"
};
