import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

const resources = {
  ar: {
    translation: {
      "app_name": "تواصل",
      "login_with_google": "تسجيل الدخول باستخدام جوجل",
      "global_chat": "المحادثة العامة",
      "private_chat": "محادثة خاصة",
      "group_chat": "مجموعة",
      "new_chat": "محادثة جديدة",
      "type_message": "اكتب رسالتك...",
      "send": "إرسال",
      "dark_mode": "الوضع الليلي",
      "light_mode": "الوضع النهاري",
      "my_pin": "رقمي التعريفي",
      "copy_pin": "نسخ الرقم",
      "pin_copied": "تم نسخ الرقم!",
      "settings": "الإعدادات",
      "audio_call": "مكالمة صوتية مشفرة",
      "media": "وسائط",
      "dashboard": "لوحة الأداء",
      "logout": "تسجيل الخروج",
      "enter_pin": "أدخل رقم 15 خانة",
      "start_chat": "بدء محادثة",
      "participants": "المشاركون",
      "create_group": "إنشاء مجموعة",
      "group_name": "اسم المجموعة",
      "enter_pins_comma": "أدخل الأرقام مفصولة بفاصلة"
    }
  },
  en: {
    translation: {
      "app_name": "Tawasol",
      "login_with_google": "Login with Google",
      "global_chat": "Global Chat",
      "private_chat": "Private Chat",
      "group_chat": "Group Chat",
      "new_chat": "New Chat",
      "type_message": "Type your message...",
      "send": "Send",
      "dark_mode": "Dark Mode",
      "light_mode": "Light Mode",
      "my_pin": "My PIN",
      "copy_pin": "Copy PIN",
      "pin_copied": "PIN Copied!",
      "settings": "Settings",
      "audio_call": "Encrypted Audio Call",
      "media": "Media",
      "dashboard": "Performance Dashboard",
      "logout": "Logout",
      "enter_pin": "Enter 15-digit PIN",
      "start_chat": "Start Chat",
      "participants": "Participants",
      "create_group": "Create Group",
      "group_name": "Group Name",
      "enter_pins_comma": "Enter PINs separated by commas"
    }
  }
};

i18n
  .use(initReactI18next)
  .init({
    resources,
    lng: "ar",
    fallbackLng: "en",
    interpolation: {
      escapeValue: false
    }
  });

export default i18n;
