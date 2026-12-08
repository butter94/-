// ==============================================
// 白鴉之憩 The White Raven's Rest
// Supabase Configuration V1.0
// ==============================================

const SUPABASE_URL =
    "https://kxxxhctceuovntfvqloz.supabase.co";

const SUPABASE_KEY =
    "sb_publishable_vltDGrMIiYnzEu3WnB-gwQ_ePzbiTuG";

const ravenDB = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY,
    {
        auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: false,
            storageKey: "white-raven-auth"
        }
    }
);

// 中文員工 ID 對應內部登入帳號

const RAVEN_ACCOUNTS = Object.freeze({
    "希珞": "owner@white-raven.invalid",
    "嘟籠": "staff01@white-raven.invalid",
    "森上梅有前": "staff02@white-raven.invalid",
    "綴花": "staff03@white-raven.invalid",
    "貓蟲": "staff04@white-raven.invalid",
    "唯": "staff05@white-raven.invalid",
    "椎名葵": "staff06@white-raven.invalid",
    "泉蓮": "staff07@white-raven.invalid",
    "春和咲": "staff08@white-raven.invalid",
    "林檎子": "staff09@white-raven.invalid"
});

// 系統權限名稱

const RAVEN_ROLES = Object.freeze({
    owner: "店長",
    manager: "管理員",
    staff: "員工"
});

// 訂單狀態名稱

const RAVEN_ORDER_STATUS = Object.freeze({
    pending: "待接單",
    accepted: "處理中",
    completed: "已完成",
    cancelled: "已取消"
});

// 預約狀態名稱

const RAVEN_RESERVATION_STATUS = Object.freeze({
    pending: "待確認",
    confirmed: "已確認",
    completed: "已完成",
    cancelled: "已取消"
});

// 員工服務狀態

const RAVEN_SERVICE_STATUS = Object.freeze({
    available: "服務中",
    busy: "忙碌中",
    off_duty: "未上班"
});

// 圖片儲存空間

const RAVEN_STORAGE_BUCKET = "raven-images";

// 全域物件

window.ravenDB = ravenDB;
window.RAVEN_ACCOUNTS = RAVEN_ACCOUNTS;
window.RAVEN_ROLES = RAVEN_ROLES;
window.RAVEN_ORDER_STATUS = RAVEN_ORDER_STATUS;
window.RAVEN_RESERVATION_STATUS =
    RAVEN_RESERVATION_STATUS;
window.RAVEN_SERVICE_STATUS = RAVEN_SERVICE_STATUS;
window.RAVEN_STORAGE_BUCKET = RAVEN_STORAGE_BUCKET;
