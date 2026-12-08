// ============================================
// 白鴉之憩｜館務管理室
// Administration System V1.0
// ============================================

"use strict";

const db = window.ravenDB;

const $ = id => document.getElementById(id);

const state = {
    user: null,
    account: null,
    profile: null,
    page: "dashboard",
    orders: [],
    reservations: [],
    menu: [],
    categories: [],
    staff: [],
    accounts: [],
    logs: [],
    privateTexts: [],
    soundEnabled: false
};

let editorType = null;
let editorId = null;
let toastTimer = null;
let refreshTimer = null;
let realtimeChannel = null;
let audioContext = null;

let loadingData = false;
let repeatRefresh = false;


// ============================================
// 基礎工具
// ============================================

function escapeHTML(value) {
    return String(value ?? "").replace(
        /[&<>"']/g,
        char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[char]
    );
}

const E = escapeHTML;

function safeImageURL(value) {
    try {
        const url = new URL(value);
        return url.protocol === "https:" ? url.href : "";
    } catch {
        return "";
    }
}

function gil(value) {
    return Number(value || 0).toLocaleString("zh-TW") + " Gil";
}

function formatTime(value) {
    if (!value) return "—";

    return new Date(value).toLocaleString("zh-TW", {
        timeZone: "Asia/Taipei",
        hour12: false
    });
}

function todayDate(value = new Date()) {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Taipei",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).format(new Date(value));
}

function isAdmin() {
    return ["owner", "manager"].includes(state.account?.role);
}

function isOwner() {
    return state.account?.role === "owner";
}

function showToast(message, error = false) {
    const toast = $("toast");

    toast.textContent = message;
    toast.className = error
        ? "toast show error"
        : "toast show";

    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => {
        toast.className = "toast";
    }, 3500);
}

function emptyMessage(message) {
    return `
        <div class="empty">
            <i class="fa-solid fa-scroll"></i>
            ${E(message)}
        </div>
    `;
}

async function queryResult(request) {
    const { data, error } = await request;

    if (error) throw error;

    return data;
}

async function copyText(text) {
    if (!text) {
        showToast("尚未設定複製文字", true);
        return;
    }

    try {
        await navigator.clipboard.writeText(text);
        showToast("已複製至剪貼簿");
    } catch {
        showToast("複製失敗，請確認瀏覽器剪貼簿權限", true);
    }
}

function profileName(userId) {
    if (!userId) return "尚未分配";

    const account = state.accounts.find(
        a => a.user_id === userId
    );

    if (account) {
        return state.staff.find(
            s => s.id === account.staff_id
        )?.name || "員工";
    }

    if (userId === state.user?.id) {
        return state.profile?.name || "本人";
    }

    return "其他員工";
}


// ============================================
// 登入與權限驗證
// ============================================

async function verifySession() {

    if (!db) {
        throw new Error("找不到 Supabase 連線設定");
    }

    const { data, error } = await db.auth.getUser();

    if (error || !data.user) {
        window.location.replace("./login.html");
        return false;
    }

    state.user = data.user;

    state.account = await queryResult(
        db.from("staff_accounts")
            .select("*")
            .eq("user_id", state.user.id)
            .maybeSingle()
    );

    if (
        !state.account ||
        !state.account.is_active ||
        !["owner", "manager", "staff"].includes(
            state.account.role
        )
    ) {
        await db.auth.signOut();
        window.location.replace("./login.html");
        return false;
    }

    if (state.account.staff_id) {
        state.profile = await queryResult(
            db.from("staff_members")
                .select("*")
                .eq("id", state.account.staff_id)
                .maybeSingle()
        );
    }

    return true;
}

function applyPermissions() {

    document.querySelectorAll("[data-admin]")
        .forEach(element => {
            element.hidden = !isAdmin();
        });

    document.querySelectorAll("[data-owner]")
        .forEach(element => {
            element.hidden = !isOwner();
        });

    $("session-name").textContent =
        state.profile?.name || "授權員工";

    $("session-role").textContent =
        RAVEN_ROLES[state.account.role] || "員工";

    $("welcome-message").textContent =
        "歡迎回來，" + (
            state.profile?.name || "酒館員工"
        );
}


// ============================================
// 後台分頁
// ============================================

const PAGE_TITLES = {
    dashboard: "館務總覽",
    orders: "訂單管理",
    reservations: "席位預約",
    menu: "珍饈酒單管理",
    staff: "駐館人員管理",
    accounts: "帳號權限管理",
    logs: "館務操作紀錄"
};

function navigate(page) {

    if (!PAGE_TITLES[page]) return;

    if (
        ["menu", "staff", "logs"].includes(page)
        && !isAdmin()
    ) {
        showToast("此功能僅供管理員使用", true);
        return;
    }

    if (page === "accounts" && !isOwner()) {
        showToast("此功能僅供店長使用", true);
        return;
    }

    state.page = page;

    document.querySelectorAll(".page")
        .forEach(section => {
            section.hidden =
                section.id !== "page-" + page;
        });

    document.querySelectorAll("[data-page]")
        .forEach(button => {
            button.classList.toggle(
                "active",
                button.dataset.page === page
            );
        });

    $("page-title").textContent = PAGE_TITLES[page];

    $("sidebar").classList.remove("open");

    window.scrollTo(0, 0);
}


// ============================================
// 讀取資料
// ============================================

async function loadData() {

    if (loadingData) {
        repeatRefresh = true;
        return;
    }

    loadingData = true;

    try {

        const currentAccount = await queryResult(
            db.from("staff_accounts")
                .select("*")
                .eq("user_id", state.user.id)
                .maybeSingle()
        );

        if (!currentAccount?.is_active) {
            await db.auth.signOut();
            window.location.replace("./login.html");
            return;
        }

        state.account = currentAccount;

        const tasks = [
            queryResult(
                db.from("orders")
                    .select("*, order_items(*)")
                    .order("created_at", {
                        ascending: false
                    })
                    .limit(500)
            ),

            queryResult(
                db.from("reservations")
                    .select("*")
                    .order("reservation_date", {
                        ascending: false
                    })
                    .limit(500)
            ),

            queryResult(
                db.from("staff_members")
                    .select("*")
                    .order("sort_order")
            )
        ];

        const [
            orders,
            reservations,
            staff
        ] = await Promise.all(tasks);

        state.orders = orders || [];
        state.reservations = reservations || [];
        state.staff = staff || [];

        state.profile = state.staff.find(
            person => person.id === state.account.staff_id
        ) || state.profile;

        if (isAdmin()) {

            const [
                menu,
                categories,
                privateTexts,
                logs
            ] = await Promise.all([
                queryResult(
                    db.from("menu_items")
                        .select("*")
                        .order("sort_order")
                ),
                queryResult(
                    db.from("menu_categories")
                        .select("*")
                        .order("sort_order")
                ),
                queryResult(
                    db.from("menu_private_texts")
                        .select("*")
                ),
                queryResult(
                    db.from("activity_logs")
                        .select("*")
                        .order("created_at", {
                            ascending: false
                        })
                        .limit(100)
                )
            ]);

            state.menu = menu || [];
            state.categories = categories || [];
            state.privateTexts = privateTexts || [];
            state.logs = logs || [];

        } else {

            state.menu = [];
            state.categories = [];
            state.privateTexts = [];
            state.logs = [];
        }

        if (isOwner()) {
            state.accounts = await queryResult(
                db.from("staff_accounts")
                    .select("*")
            ) || [];
        } else {
            state.accounts = [state.account];
        }

        applyPermissions();

        if (
            (!isAdmin() &&
                ["menu", "staff", "logs"].includes(state.page))
            ||
            (!isOwner() && state.page === "accounts")
        ) {
            $("editor-dialog").close();
            navigate("dashboard");
        }

        renderAll();

    } catch (error) {

        console.error(error);
        showToast(
            "資料載入失敗：" + error.message,
            true
        );

    } finally {

        loadingData = false;

        if (repeatRefresh) {
            repeatRefresh = false;
            loadData();
        }
    }
}

function renderAll() {

    renderDashboard();
    renderOrders();
    renderReservations();

    if (isAdmin()) {
        renderMenuFilter();
        renderMenu();
        renderStaff();
        renderLogs();
    } else {
        $("menu-list").innerHTML = "";
        $("staff-list").innerHTML = "";
        $("logs-list").innerHTML = "";
    }

    if (isOwner()) {
        renderAccounts();
    } else {
        $("accounts-list").innerHTML = "";
    }
}


// ============================================
// 館務總覽
// ============================================

function renderDashboard() {

    const pending = state.orders.filter(
        o => o.status === "pending"
    );

    const accepted = state.orders.filter(
        o => o.status === "accepted"
    );

    const completed = state.orders.filter(
        o => o.status === "completed"
            && o.completed_at
            && todayDate(o.completed_at) === todayDate()
    );

    const revenue = completed.reduce(
        (sum, order) =>
            sum + Number(order.total_price),
        0
    );

    $("stat-pending").textContent = pending.length;
    $("stat-accepted").textContent = accepted.length;
    $("stat-completed").textContent = completed.length;
    $("stat-revenue").textContent = gil(revenue);

    $("pending-badge").textContent = pending.length;

    $("dashboard-orders").innerHTML = pending.length
        ? `<div class="cards-grid">
            ${pending.slice(0, 4).map(orderCard).join("")}
           </div>`
        : emptyMessage("目前沒有待接取訂單");
}


// ============================================
// 訂單管理
// ============================================

function orderCard(order) {

    const items = order.order_items || [];

    const canHandle =
        order.assigned_to === state.user?.id
        || isAdmin();

    const canCancel =
        order.status === "pending"
        || (
            order.status === "accepted"
            && canHandle
        );

    return `
        <article class="order-card">

            <div class="card-heading">

                <h3>
                    訂單 #${E(order.order_number)}
                </h3>

                <span class="status ${E(order.status)}">
                    ${E(RAVEN_ORDER_STATUS[order.status])}
                </span>

            </div>

            <div class="muted">
                旅人：${E(order.customer_name)}
                <br>
                下單時間：${E(formatTime(order.created_at))}
                <br>
                接單人員：${E(profileName(order.assigned_to))}
            </div>

            ${
                order.customer_notes
                    ? `<p class="muted">
                        備註：${E(order.customer_notes)}
                       </p>`
                    : ""
            }

            <div class="order-items">

                ${items.map(item => `
                    <div class="order-item">

                        <div>
                            <strong>
                                ${E(item.item_name)}
                            </strong>

                            <span class="muted">
                                ${gil(item.unit_price)}
                                × ${E(item.quantity)}
                            </span>
                        </div>

                        <button
                            class="button secondary small"
                            data-action="copy-item"
                            data-order="${E(order.id)}"
                            data-id="${E(item.id)}"
                            ${item.copy_text ? "" : "disabled"}
                        >
                            <i class="fa-solid fa-copy"></i>
                            複製
                        </button>

                    </div>
                `).join("")}

            </div>

            <div class="order-total">
                <span>訂單總計</span>
                <strong>${gil(order.total_price)}</strong>
            </div>

            <button
                class="button secondary"
                data-action="copy-order"
                data-id="${E(order.id)}"
                ${items.some(i => i.copy_text) ? "" : "disabled"}
            >
                <i class="fa-solid fa-copy"></i>
                複製全部餐點文字
            </button>

            <div class="card-actions">

                ${
                    order.status === "pending"
                        ? `
                        <button
                            class="button primary"
                            data-action="accept-order"
                            data-id="${E(order.id)}"
                        >
                            接取訂單
                        </button>`
                        : ""
                }

                ${
                    order.status === "accepted" && canHandle
                        ? `
                        <button
                            class="button success"
                            data-action="complete-order"
                            data-id="${E(order.id)}"
                        >
                            完成訂單
                        </button>`
                        : ""
                }

                ${
                    canCancel
                        ? `
                        <button
                            class="button danger"
                            data-action="cancel-order"
                            data-id="${E(order.id)}"
                        >
                            取消訂單
                        </button>`
                        : ""
                }

                ${
                    isOwner()
                    && ["completed", "cancelled"]
                        .includes(order.status)
                        ? `
                        <button
                            class="button danger"
                            data-action="delete-order"
                            data-id="${E(order.id)}"
                        >
                            刪除紀錄
                        </button>`
                        : ""
                }

            </div>

        </article>
    `;
}

function renderOrders() {

    const status = $("order-filter").value;

    const keyword =
        $("order-search").value.trim().toLowerCase();

    const orders = state.orders.filter(order => {

        const statusMatch =
            status === "all"
            || order.status === status;

        const keywordMatch = (
            order.customer_name
            + " "
            + order.order_number
        ).toLowerCase().includes(keyword);

        return statusMatch && keywordMatch;
    });

    $("orders-list").innerHTML = orders.length
        ? orders.map(orderCard).join("")
        : emptyMessage("沒有符合條件的訂單");
}

async function processOrder(action, id) {

    const methods = {
        "accept-order": "accept_order",
        "complete-order": "complete_order",
        "cancel-order": "cancel_order"
    };

    if (
        action === "cancel-order"
        && !confirm("確定取消此筆訂單？")
    ) {
        return;
    }

    if (
        action === "complete-order"
        && !confirm("確認餐點已全部交付？")
    ) {
        return;
    }

    await queryResult(
        db.rpc(methods[action], {
            p_order_id: id
        })
    );

    showToast("訂單狀態已更新");

    await loadData();
}


// ============================================
// 預約管理
// ============================================

function renderReservations() {

    const filter = $("reservation-filter").value;

    const keyword = $("reservation-search")
        .value.trim().toLowerCase();

    const reservations = state.reservations.filter(r =>
        (filter === "all" || r.status === filter)
        && r.customer_name.toLowerCase().includes(keyword)
    );

    $("reservations-list").innerHTML =
        reservations.length
            ? reservations.map(r => `
                <article class="order-card">

                    <div class="card-heading">

                        <h3>
                            預約 #${E(r.reservation_number)}
                        </h3>

                        <span class="status ${E(r.status)}">
                            ${E(
                                RAVEN_RESERVATION_STATUS[r.status]
                            )}
                        </span>

                    </div>

                    <div class="muted">
                        旅人：${E(r.customer_name)}
                        <br>
                        聯絡：${E(r.contact)}
                        <br>
                        日期：${E(r.reservation_date)}
                        <br>
                        時間：${E(r.reservation_time)}
                        <br>
                        人數：${E(r.guest_count)} 人
                        <br>
                        席位：${E(r.seat_area || "未指定")}
                        <br>
                        備註：${E(r.notes || "無")}
                    </div>

                    ${
                        r.order_id
                            ? `<p class="private-label">
                                此預約包含預點餐點
                               </p>`
                            : ""
                    }

                    <div class="card-actions">

                        ${
                            r.status === "pending"
                                ? `
                                <button
                                    class="button primary"
                                    data-action="reservation-status"
                                    data-value="confirmed"
                                    data-id="${E(r.id)}"
                                >確認預約</button>`
                                : ""
                        }

                        ${
                            r.status === "confirmed"
                                ? `
                                <button
                                    class="button success"
                                    data-action="reservation-status"
                                    data-value="completed"
                                    data-id="${E(r.id)}"
                                >完成預約</button>`
                                : ""
                        }

                        ${
                            ["pending","confirmed"].includes(r.status)
                                ? `
                                <button
                                    class="button danger"
                                    data-action="reservation-status"
                                    data-value="cancelled"
                                    data-id="${E(r.id)}"
                                >取消預約</button>`
                                : ""
                        }

                    </div>

                </article>
            `).join("")
            : emptyMessage("目前沒有符合條件的預約");
}


// ============================================
// 菜單管理
// ============================================

function renderMenuFilter() {

    const select = $("menu-filter");
    const old = select.value;

    select.innerHTML = `
        <option value="all">全部分類</option>
        ${state.categories.map(category => `
            <option value="${E(category.id)}">
                ${E(category.name)}
            </option>
        `).join("")}
    `;

    const valid =
        old === "all"
        || state.categories.some(c => c.id === old);

    select.value = valid ? old : "all";
}

function imageHTML(url, className, icon) {

    const safe = safeImageURL(url);

    return safe
        ? `<img
            src="${E(safe)}"
            class="${className}"
            alt=""
            loading="lazy"
           >`
        : `<div class="${className} image-placeholder">
            <i class="fa-solid ${icon}"></i>
           </div>`;
}

function renderMenu() {

    const category = $("menu-filter").value;

    const availability =
        $("availability-filter").value;

    const keyword = $("menu-search")
        .value.trim().toLowerCase();

    const menu = state.menu.filter(item =>
        (category === "all"
            || item.category_id === category)
        &&
        (availability === "all"
            || String(item.is_available) === availability)
        &&
        (
            (item.name || "")
            + " "
            + (item.en_name || "")
        ).toLowerCase().includes(keyword)
    );

    $("menu-list").innerHTML = menu.length
        ? menu.map(item => {

            const privateText = state.privateTexts.find(
                t => t.menu_item_id === item.id
            )?.copy_text;

            const categoryName = state.categories.find(
                c => c.id === item.category_id
            )?.name || "";

            return `
                <article class="management-card">

                    <div class="card-heading">
                        <span class="muted">
                            ${E(categoryName)}
                        </span>

                        <span class="status ${
                            item.is_available
                                ? "available"
                                : "unavailable"
                        }">
                            ${
                                item.is_available
                                    ? "已上架"
                                    : "已下架"
                            }
                        </span>
                    </div>

                    <div class="management-info">

                        ${imageHTML(
                            item.image_url,
                            "item-image",
                            "fa-utensils"
                        )}

                        <div>
                            <h3>${E(item.name)}</h3>
                            <p>${E(item.en_name)}</p>
                            <strong class="price">
                                ${gil(item.price)}
                            </strong>
                            <p>${E(item.description)}</p>
                        </div>

                    </div>

                    <div class="private-label">
                        <i class="fa-solid fa-lock"></i>
                        員工專用文字：
                        ${privateText ? "已設定" : "未設定"}
                    </div>

                    <div class="card-actions">

                        <button
                            class="button secondary"
                            data-action="edit-menu"
                            data-id="${E(item.id)}"
                        >編輯餐點</button>

                        <button
                            class="button ${
                                item.is_available
                                    ? "danger"
                                    : "success"
                            }"
                            data-action="toggle-menu"
                            data-id="${E(item.id)}"
                        >
                            ${
                                item.is_available
                                    ? "下架"
                                    : "上架"
                            }
                        </button>

                    </div>

                </article>
            `;
        }).join("")
        : emptyMessage("沒有符合條件的餐點");
}


// ============================================
// 員工管理
// ============================================

function renderStaff() {

    $("staff-list").innerHTML = state.staff.length
        ? state.staff.map(person => `

            <article class="management-card">

                <div class="card-heading">

                    <span class="muted">
                        排序：${E(person.sort_order)}
                    </span>

                    <span class="status ${
                        person.is_published
                            ? "available"
                            : "unavailable"
                    }">
                        ${
                            person.is_published
                                ? "已公開"
                                : "已隱藏"
                        }
                    </span>

                </div>

                <div class="management-info">

                    ${safeImageURL(person.image_url) ? `
                        <div class="staff-image" style="overflow:hidden;box-sizing:border-box">
                            <div style="width:100%;height:100%;overflow:hidden;border-radius:50%">
                                <img src="${E(safeImageURL(person.image_url))}" alt=""
                                    loading="lazy" style="width:100%;height:100%;${staffCropStyle(staffCropValues(person))}">
                            </div>
                        </div>` : imageHTML(person.image_url, "staff-image", "fa-user")}

                    <div>

                        <h3>${E(person.name)}</h3>

                        <p>${E(person.en_name)}</p>

                        <p>${E(person.title)}</p>

                        <span class="status ${
                            E(person.service_status)
                        }">
                            ${
                                E(
                                    RAVEN_SERVICE_STATUS[
                                        person.service_status
                                    ]
                                )
                            }
                        </span>

                    </div>

                </div>

                <p class="muted">
                    ${E(person.biography || "尚未設定介紹")}
                </p>

                <div class="card-actions">

                    <button
                        class="button secondary"
                        data-action="edit-staff"
                        data-id="${E(person.id)}"
                    >
                        編輯資料
                    </button>

                    <button
                        class="button ${
                            person.is_published
                                ? "danger"
                                : "success"
                        }"
                        data-action="toggle-staff"
                        data-id="${E(person.id)}"
                    >
                        ${
                            person.is_published
                                ? "隱藏"
                                : "公開"
                        }
                    </button>

                </div>

            </article>

        `).join("")
        : emptyMessage("尚未建立員工資料");
}


// ============================================
// 員工帳號權限
// ============================================

function renderAccounts() {

    $("accounts-list").innerHTML =
        state.accounts.map(account => {

            const person = state.staff.find(
                s => s.id === account.staff_id
            );

            const own =
                account.user_id === state.user.id;

            return `

                <tr>

                    <td>${E(person?.name || "未綁定")}</td>

                    <td>
                        ${E(RAVEN_ROLES[account.role])}
                    </td>

                    <td>
                        <span class="status ${
                            account.is_active
                                ? "available"
                                : "unavailable"
                        }">
                            ${
                                account.is_active
                                    ? "啟用"
                                    : "停用"
                            }
                        </span>
                    </td>

                    <td>

                        <button
                            class="button secondary small"
                            data-action="edit-account"
                            data-id="${E(account.user_id)}"
                            ${own ? "disabled" : ""}
                        >
                            修改權限
                        </button>

                        <button
                            class="button danger small"
                            data-action="toggle-account"
                            data-id="${E(account.user_id)}"
                            ${own ? "disabled" : ""}
                        >
                            ${
                                account.is_active
                                    ? "停用"
                                    : "啟用"
                            }
                        </button>

                    </td>

                </tr>

            `;
        }).join("");
}


// ============================================
// 操作紀錄
// ============================================

function renderLogs() {

    const labels = {
        accept_order: "接取訂單",
        complete_order: "完成訂單",
        cancel_order: "取消訂單",
        update_reservation_status: "更新預約"
    };

    $("logs-list").innerHTML = state.logs.length
        ? state.logs.map(log => `

            <tr>

                <td>
                    ${E(formatTime(log.created_at))}
                </td>

                <td>
                    ${E(profileName(log.user_id))}
                </td>

                <td>
                    ${E(labels[log.action] || log.action)}
                </td>

                <td>
                    ${E(log.target_id)}
                </td>

            </tr>

        `).join("")
        : `<tr>
            <td colspan="4">
                目前沒有操作紀錄
            </td>
           </tr>`;
}


// ============================================
// 編輯視窗工具
// ============================================

function field(label, name, value = "", type = "text") {

    return `
        <div class="editor-field">

            <label for="field-${name}">
                ${E(label)}
            </label>

            <input
                id="field-${name}"
                name="${name}"
                type="${type}"
                value="${E(value)}"
                ${
                    type === "number"
                        ? 'min="0" step="1" required'
                        : ""
                }
                ${name === "name" ? "required" : ""}
            >

        </div>
    `;
}

function textareaField(label, name, value = "") {

    return `
        <div class="editor-field">

            <label for="field-${name}">
                ${E(label)}
            </label>

            <textarea
                id="field-${name}"
                name="${name}"
            >${E(value)}</textarea>

        </div>
    `;
}

function selectField(label, name, options, current) {

    return `
        <div class="editor-field">

            <label for="field-${name}">
                ${E(label)}
            </label>

            <select id="field-${name}"
                    name="${name}"
                    required>

                ${options.map(option => `

                    <option
                        value="${E(option.value)}"
                        ${
                            option.value === current
                                ? "selected"
                                : ""
                        }
                    >
                        ${E(option.label)}
                    </option>

                `).join("")}

            </select>

        </div>
    `;
}

function checkField(label, name, checked) {

    return `
        <label class="check-field">

            <input
                type="checkbox"
                name="${name}"
                ${checked ? "checked" : ""}
            >

            ${E(label)}

        </label>
    `;
}

function uploadField(url) {

    return `
        ${field("圖片網址", "image_url", url || "", "url")}

        <div class="editor-field">

            <label for="image-file">
                上傳新圖片
            </label>

            <input
                id="image-file"
                name="image_file"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
            >

            <p class="muted">
                支援 JPG、PNG、WEBP、GIF，最大 5 MB。
            </p>

        </div>
    `;
}

// 員工照片構圖（與前台相同的裁切方式）
function staffCropValue(value, min, max, fallback) {
    const n = value == null || value === "" ? fallback : Number(value);
    return Number.isFinite(n)
        ? Math.round(Math.max(min, Math.min(max, n))) : fallback;
}

function staffCropValues(person) {
    return {
        x: staffCropValue(person.image_position_x, 0, 100, 50),
        y: staffCropValue(person.image_position_y, 0, 100, 50),
        zoom: staffCropValue(person.image_zoom, 100, 250, 100)
    };
}

function staffCropStyle(crop) {
    return `object-fit:cover;object-position:${crop.x}% ${crop.y}%;transform-origin:${crop.x}% ${crop.y}%;transform:scale(${crop.zoom / 100});`;
}

function staffCropField(person) {
    const crop = staffCropValues(person);
    const range = (label, name, min, max, value, suffix) => `
        <div class="editor-field">
            <label for="field-${name}">${label}：
                <output id="output-${name}">${value}${suffix}</output>
            </label>
            <input id="field-${name}" name="${name}" type="range"
                min="${min}" max="${max}" step="1" value="${value}"
                style="width:100%;padding:0;accent-color:var(--bronze,#a98752)">
        </div>`;
    return `
        <section style="border:1px solid var(--bronze,#a98752);border-radius:8px;padding:16px;margin:12px 0">
            <h3>員工照片構圖</h3>
            <p class="muted">拖曳照片或使用拉桿調整，儲存後同步至前台。</p>
            <div style="width:144px;height:176px;box-sizing:border-box;border:2px solid var(--bronze,#a98752);padding:8px;border-radius:50%;margin:16px auto">
                <div id="admin-crop-frame" style="width:100%;height:100%;box-sizing:border-box;position:relative;border:1px solid var(--bronze,#a98752);border-radius:50%;overflow:hidden;background:var(--parchment,#e5d5bc);touch-action:none;cursor:grab">
                    <span id="admin-crop-placeholder" style="position:absolute;inset:0;display:grid;place-items:center">尚無照片</span>
                    <img id="admin-crop-preview" alt="前台照片預覽" draggable="false"
                         style="display:none;width:100%;height:100%;max-width:none;pointer-events:none;${staffCropStyle(crop)}">
                </div>
            </div>
            ${range("水平位置", "image_position_x", 0, 100, crop.x, "%")}
            ${range("垂直位置", "image_position_y", 0, 100, crop.y, "%")}
            ${range("縮放比例", "image_zoom", 100, 250, crop.zoom, "%")}
            <button type="button" class="button secondary" id="admin-crop-reset">重設照片位置</button>
        </section>`;
}

let cleanupStaffCrop = null;
function setupStaffCrop() {
    const frame = $("admin-crop-frame");
    const img = $("admin-crop-preview");
    const placeholder = $("admin-crop-placeholder");
    const fields = ["image_position_x", "image_position_y", "image_zoom"];
    const inputs = fields.map(name => $("field-" + name));
    const urlInput = $("field-image_url");
    const fileInput = $("image-file");
    let blobURL = null;
    let drag = null;

    const current = () => staffCropValues(Object.fromEntries(
        fields.map((name, i) => [name, inputs[i].value])
    ));
    const update = () => {
        fields.forEach((name, i) => {
            $("output-" + name).textContent = inputs[i].value + "%";
        });
        img.style.cssText = "width:100%;height:100%;max-width:none;pointer-events:none;"
            + staffCropStyle(current());
        img.style.display = img.complete && img.naturalWidth ? "block" : "none";
        placeholder.style.display = img.style.display === "block" ? "none" : "grid";
    };
    const release = () => {
        if (blobURL) URL.revokeObjectURL(blobURL);
        blobURL = null;
    };
    const source = () => {
        release();
        const file = fileInput.files[0];
        if (file && ["image/jpeg","image/png","image/webp","image/gif"].includes(file.type)
            && file.size <= 5 * 1024 * 1024) {
            blobURL = URL.createObjectURL(file);
        }
        const src = blobURL || safeImageURL(urlInput.value);
        img.style.display = "none";
        placeholder.style.display = "grid";
        if (src) img.src = src;
        else img.removeAttribute("src");
        update();
    };
    img.onload = update;
    img.onerror = () => {
        img.style.display = "none";
        placeholder.style.display = "grid";
    };
    inputs.forEach(input => input.oninput = update);
    urlInput.oninput = source;
    fileInput.onchange = source;
    $("admin-crop-reset").onclick = () => {
        [50, 50, 100].forEach((v, i) => inputs[i].value = v);
        update();
    };
    frame.onpointerdown = e => {
        if (!img.naturalWidth || img.style.display === "none" || !e.isPrimary || e.button !== 0) return;
        const crop = current();
        const w = frame.clientWidth, h = frame.clientHeight;
        const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight) * crop.zoom / 100;
        drag = { id: e.pointerId, px: e.clientX, py: e.clientY, x: crop.x, y: crop.y,
            ox: Math.max(0, img.naturalWidth * scale - w),
            oy: Math.max(0, img.naturalHeight * scale - h) };
        frame.setPointerCapture(e.pointerId);
        frame.style.cursor = "grabbing";
    };
    frame.onpointermove = e => {
        if (!drag || drag.id !== e.pointerId) return;
        if (drag.ox > 0.1) inputs[0].value = staffCropValue(drag.x - (e.clientX - drag.px) * 100 / drag.ox, 0, 100, 50);
        if (drag.oy > 0.1) inputs[1].value = staffCropValue(drag.y - (e.clientY - drag.py) * 100 / drag.oy, 0, 100, 50);
        update();
    };
    frame.onpointerup = frame.onpointercancel = frame.onlostpointercapture = () => {
        drag = null;
        frame.style.cursor = "grab";
    };
    cleanupStaffCrop = () => {
        release();
        img.onload = img.onerror = null;
        img.removeAttribute("src");
        cleanupStaffCrop = null;
    };
    source();
}

$("editor-dialog").addEventListener("close", () => cleanupStaffCrop?.());

function openEditor(type, id = null) {

    if (!isAdmin()) return;

    editorType = type;
    editorId = id;

    let html = "";

    if (type === "menu") {

        const item = state.menu.find(
            m => m.id === id
        ) || {};

        if (id && !item.id) return;

        const privateText = state.privateTexts.find(
            t => t.menu_item_id === id
        )?.copy_text || "";

        $("dialog-title").textContent =
            id ? "編輯餐點" : "新增餐點";

        html = `

            ${field("餐點名稱", "name", item.name)}

            ${field("英文名稱", "en_name", item.en_name)}

            ${selectField(
                "餐點分類",
                "category_id",
                state.categories.map(c => ({
                    value: c.id,
                    label: c.name
                })),
                item.category_id || state.categories[0]?.id
            )}

            <div class="field-grid">

                ${field(
                    "價格（Gil）",
                    "price",
                    item.price ?? 0,
                    "number"
                )}

                ${field(
                    "顯示排序",
                    "sort_order",
                    item.sort_order ?? 0,
                    "number"
                )}

            </div>

            ${field("餐點標籤", "badge", item.badge)}

            ${textareaField(
                "餐點介紹",
                "description",
                item.description
            )}

            ${uploadField(item.image_url)}

            <div class="private-field">

                ${textareaField(
                    "員工專用複製文字",
                    "copy_text",
                    privateText
                )}

                <p>
                    此文字僅供後台員工讀取。
                    前台客人無法存取。
                </p>

            </div>

            ${checkField(
                "於前台上架此餐點",
                "is_available",
                item.is_available ?? true
            )}

        `;
    }

    if (type === "staff") {

        const person = state.staff.find(
            s => s.id === id
        ) || {};

        if (id && !person.id) return;

        $("dialog-title").textContent =
            id ? "編輯員工資料" : "新增員工資料";

        html = `

            ${field("員工名稱", "name", person.name)}

            ${field("英文名稱", "en_name", person.en_name)}

            <div class="field-grid">

                ${field(
                    "職稱",
                    "title",
                    person.title || "員工"
                )}

                ${field(
                    "英文職稱",
                    "en_title",
                    person.en_title
                )}

            </div>

            ${textareaField(
                "人物介紹與背景故事",
                "biography",
                person.biography
            )}

            ${textareaField(
                "角色代表台詞",
                "quote",
                person.quote
            )}

            ${uploadField(person.image_url)}

            ${staffCropField(person)}

            ${selectField(
                "服務狀態",
                "service_status",
                [
                    { value: "available", label: "服務中" },
                    { value: "busy", label: "忙碌中" },
                    { value: "off_duty", label: "未上班" }
                ],
                person.service_status || "off_duty"
            )}

            ${field(
                "前台排列順序",
                "sort_order",
                person.sort_order ?? state.staff.length + 1,
                "number"
            )}

            ${checkField(
                "公開顯示於前台",
                "is_published",
                person.is_published ?? true
            )}

        `;
    }

    if (type === "account") {

        if (!isOwner() || id === state.user.id) return;

        const account = state.accounts.find(
            a => a.user_id === id
        );

        if (!account) return;

        $("dialog-title").textContent = "修改帳號權限";

        html = `

            ${selectField(
                "綁定員工資料",
                "staff_id",
                state.staff.map(s => ({
                    value: s.id,
                    label: s.name
                })),
                account.staff_id
            )}

            ${selectField(
                "系統權限",
                "role",
                [
                    { value: "owner", label: "店長" },
                    { value: "manager", label: "管理員" },
                    { value: "staff", label: "一般員工" }
                ],
                account.role
            )}

            ${checkField(
                "啟用帳號",
                "is_active",
                account.is_active
            )}

        `;
    }

    $("editor-fields").innerHTML = html;

    $("editor-dialog").showModal();
    if (type === "staff") setupStaffCrop();
}


// ============================================
// Storage 圖片上傳
// ============================================

async function uploadImage(file, folder) {

    if (!file || !file.size) return null;

    const allowedTypes = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
        "image/gif": "gif"
    };

    const extension = allowedTypes[file.type];

    if (!extension) {
        throw new Error("不支援的圖片格式");
    }

    if (file.size > 5 * 1024 * 1024) {
        throw new Error("圖片不可超過 5 MB");
    }

    const path =
        folder + "/" + crypto.randomUUID()
        + "." + extension;

    await queryResult(
        db.storage
            .from(RAVEN_STORAGE_BUCKET)
            .upload(path, file, {
                contentType: file.type,
                upsert: false
            })
    );

    const { data } = db.storage
        .from(RAVEN_STORAGE_BUCKET)
        .getPublicUrl(path);

    return data.publicUrl;
}


// ============================================
// 儲存編輯資料
// ============================================

$("editor-form").addEventListener(
    "submit",
    async event => {

        event.preventDefault();

        if (!isAdmin()) return;

        const button = $("save-editor");

        button.disabled = true;

        const formData = new FormData(event.target);

        const get = key =>
            String(formData.get(key) ?? "").trim();

        const number = key => {

            const value = Number(get(key));

            if (
                !Number.isInteger(value)
                || value < 0
                || value > 2147483647
            ) {
                throw new Error("數值格式錯誤");
            }

            return value;
        };

        try {

            if (editorType === "menu") {

                if (!get("name")) {
                    throw new Error("請輸入餐點名稱");
                }

                const price = number("price");
                const sortOrder = number("sort_order");

                const uploaded = await uploadImage(
                    formData.get("image_file"),
                    "menu"
                );

                const imageURL =
                    uploaded || get("image_url");

                if (imageURL && !safeImageURL(imageURL)) {
                    throw new Error("圖片網址須使用 HTTPS");
                }

                const payload = {
                    name: get("name"),
                    en_name: get("en_name"),
                    category_id: get("category_id"),
                    price: price,
                    sort_order: sortOrder,
                    badge: get("badge"),
                    description: get("description"),
                    image_url: imageURL,
                    is_available: formData.has("is_available")
                };

                const saved = editorId
                    ? await queryResult(
                        db.from("menu_items")
                            .update(payload)
                            .eq("id", editorId)
                            .select("id")
                            .single()
                    )
                    : await queryResult(
                        db.from("menu_items")
                            .insert(payload)
                            .select("id")
                            .single()
                    );

                editorId = saved.id;

                await queryResult(
                    db.from("menu_private_texts")
                        .upsert({
                            menu_item_id: saved.id,
                            copy_text: get("copy_text"),
                            updated_at: new Date().toISOString()
                        }, {
                            onConflict: "menu_item_id"
                        })
                );
            }

            if (editorType === "staff") {

                if (!get("name")) {
                    throw new Error("請輸入員工名稱");
                }

                const sortOrder = number("sort_order");

                const uploaded = await uploadImage(
                    formData.get("image_file"),
                    "staff"
                );

                const imageURL =
                    uploaded || get("image_url");

                if (imageURL && !safeImageURL(imageURL)) {
                    throw new Error("圖片網址須使用 HTTPS");
                }

                const payload = {
                    name: get("name"),
                    en_name: get("en_name"),
                    title: get("title"),
                    en_title: get("en_title"),
                    biography: get("biography"),
                    quote: get("quote"),
                    image_url: imageURL,
                    image_position_x: staffCropValue(get("image_position_x"), 0, 100, 50),
                    image_position_y: staffCropValue(get("image_position_y"), 0, 100, 50),
                    image_zoom: staffCropValue(get("image_zoom"), 100, 250, 100),
                    service_status: get("service_status"),
                    sort_order: sortOrder,
                    is_published: formData.has("is_published")
                };

                if (editorId) {

                    await queryResult(
                        db.from("staff_members")
                            .update(payload)
                            .eq("id", editorId)
                            .select("id")
                            .single()
                    );

                } else {

                    await queryResult(
                        db.from("staff_members")
                            .insert(payload)
                            .select("id")
                            .single()
                    );
                }
            }

            if (editorType === "account") {

                if (
                    !isOwner()
                    || editorId === state.user.id
                ) {
                    throw new Error("沒有修改權限");
                }

                if (
                    !confirm("確定變更此員工的帳號權限？")
                ) {
                    return;
                }

                await queryResult(
                    db.from("staff_accounts")
                        .update({
                            staff_id: get("staff_id"),
                            role: get("role"),
                            is_active:
                                formData.has("is_active")
                        })
                        .eq("user_id", editorId)
                        .select("user_id")
                        .single()
                );
            }

            $("editor-dialog").close();

            showToast("資料已成功儲存");

            await loadData();

        } catch (error) {

            console.error(error);

            showToast(
                "儲存失敗：" + error.message,
                true
            );

        } finally {

            button.disabled = false;
        }
    }
);


// ============================================
// 按鈕統一事件管理
// ============================================

document.addEventListener(
    "click",
    async event => {

        const button = event.target.closest("button");

        if (!button || button.disabled) return;

        if (button.dataset.page) {
            navigate(button.dataset.page);
            return;
        }

        if (button.dataset.go) {
            navigate(button.dataset.go);
            return;
        }

        const action = button.dataset.action;
        const id = button.dataset.id;

        if (!action) return;

        button.disabled = true;

        try {

            if (action === "copy-item") {

                const order = state.orders.find(
                    o => o.id === button.dataset.order
                );

                const item = order?.order_items.find(
                    i => i.id === id
                );

                await copyText(item?.copy_text || "");
            }

            if (action === "copy-order") {

                const order = state.orders.find(
                    o => o.id === id
                );

                const text = (order?.order_items || [])
                    .filter(item => item.copy_text)
                    .map(item => item.copy_text)
                    .join("\n");

                await copyText(text);
            }

            if ([
                "accept-order",
                "complete-order",
                "cancel-order"
            ].includes(action)) {
                await processOrder(action, id);
            }

            if (action === "delete-order" && isOwner()) {

                if (
                    !confirm("確定永久刪除此筆歷史訂單？")
                ) return;

                await queryResult(
                    db.from("orders")
                        .delete()
                        .eq("id", id)
                        .select("id")
                        .single()
                );

                showToast("訂單紀錄已刪除");
                await loadData();
            }

            if (action === "reservation-status") {

                if (
                    button.dataset.value === "cancelled"
                    && !confirm("確定取消此筆預約？")
                ) return;

                await queryResult(
                    db.rpc("update_reservation_status", {
                        p_reservation_id: id,
                        p_status: button.dataset.value
                    })
                );

                showToast("預約狀態已更新");
                await loadData();
            }

            if (action === "edit-menu" && isAdmin()) {
                openEditor("menu", id);
            }

            if (action === "toggle-menu" && isAdmin()) {

                const item = state.menu.find(
                    m => m.id === id
                );

                if (!item) return;

                await queryResult(
                    db.from("menu_items")
                        .update({
                            is_available: !item.is_available
                        })
                        .eq("id", id)
                        .select("id")
                        .single()
                );

                showToast(
                    item.is_available ? "餐點已下架" : "餐點已上架"
                );

                await loadData();
            }

            if (action === "edit-staff" && isAdmin()) {
                openEditor("staff", id);
            }

            if (action === "toggle-staff" && isAdmin()) {

                const person = state.staff.find(
                    s => s.id === id
                );

                if (!person) return;

                await queryResult(
                    db.from("staff_members")
                        .update({
                            is_published: !person.is_published
                        })
                        .eq("id", id)
                        .select("id")
                        .single()
                );

                showToast("員工公開狀態已更新");
                await loadData();
            }

            if (action === "edit-account" && isOwner()) {
                openEditor("account", id);
            }

            if (action === "toggle-account" && isOwner()) {

                if (id === state.user.id) {
                    throw new Error("不可停用自己的帳號");
                }

                const account = state.accounts.find(
                    a => a.user_id === id
                );

                if (!account) return;

                const message = account.is_active
                    ? "確定停用此員工帳號？"
                    : "確定重新啟用此員工帳號？";

                if (!confirm(message)) return;

                await queryResult(
                    db.from("staff_accounts")
                        .update({
                            is_active: !account.is_active
                        })
                        .eq("user_id", id)
                        .select("user_id")
                        .single()
                );

                showToast("帳號狀態已更新");
                await loadData();
            }

        } catch (error) {

            console.error(error);

            showToast(
                "操作失敗：" + error.message,
                true
            );

            await loadData();

        } finally {

            button.disabled = false;
        }
    }
);


// ============================================
// 即時通知音效
// ============================================

async function enableSound() {

    const AudioContextClass =
        window.AudioContext || window.webkitAudioContext;

    if (!AudioContextClass) {
        showToast("此瀏覽器不支援通知音效", true);
        return;
    }

    try {

        audioContext =
            audioContext || new AudioContextClass();

        await audioContext.resume();

        state.soundEnabled = !state.soundEnabled;

        $("sound-button").innerHTML =
            state.soundEnabled
                ? `
                    <i class="fa-solid fa-bell"></i>
                    通知音已啟用
                  `
                : `
                    <i class="fa-solid fa-bell-slash"></i>
                    啟用通知音
                  `;

        if (state.soundEnabled) {
            playNotification();
        }

    } catch {
        showToast("無法啟用通知音效", true);
    }
}

function playNotification() {

    if (!state.soundEnabled || !audioContext) return;

    const notes = [523.25, 659.25, 783.99];

    notes.forEach((frequency, index) => {

        const oscillator =
            audioContext.createOscillator();

        const gain = audioContext.createGain();

        const start =
            audioContext.currentTime + index * .16;

        oscillator.type = "sine";
        oscillator.frequency.value = frequency;

        gain.gain.setValueAtTime(.12, start);

        gain.gain.exponentialRampToValueAtTime(
            .001,
            start + .45
        );

        oscillator.connect(gain);
        gain.connect(audioContext.destination);

        oscillator.start(start);
        oscillator.stop(start + .5);
    });
}


// ============================================
// Supabase Realtime
// ============================================

function scheduleRefresh() {

    clearTimeout(refreshTimer);

    refreshTimer = setTimeout(loadData, 350);
}

function subscribeRealtime() {

    realtimeChannel = db.channel("white-raven-admin");

    [
        "orders",
        "reservations",
        "menu_items",
        "menu_categories",
        "staff_members"
    ].forEach(table => {

        realtimeChannel.on(
            "postgres_changes",
            {
                event: "*",
                schema: "public",
                table: table
            },
            payload => {

                if (payload.eventType === "INSERT") {

                    if (table === "orders") {
                        showToast("收到新的旅人訂單！");
                        playNotification();
                    }

                    if (table === "reservations") {
                        showToast("收到新的席位預約！");
                        playNotification();
                    }
                }

                scheduleRefresh();
            }
        );
    });

    realtimeChannel.subscribe(status => {

        if (status === "CHANNEL_ERROR") {
            console.warn("即時訂閱暫時無法連線");
        }
    });
}


// ============================================
// 頁面控制
// ============================================

$("add-menu").onclick = () => openEditor("menu");

$("add-staff").onclick = () => openEditor("staff");

$("close-dialog").onclick =
    () => $("editor-dialog").close();

$("cancel-dialog").onclick =
    () => $("editor-dialog").close();

$("mobile-menu").onclick = () =>
    $("sidebar").classList.toggle("open");

$("sound-button").onclick = enableSound;

$("refresh-button").onclick = loadData;

$("order-filter").onchange = renderOrders;

$("order-search").oninput = renderOrders;

$("reservation-filter").onchange = renderReservations;

$("reservation-search").oninput = renderReservations;

$("menu-filter").onchange = renderMenu;

$("availability-filter").onchange = renderMenu;

$("menu-search").oninput = renderMenu;

$("logout-button").onclick = async () => {

    try {

        if (realtimeChannel) {
            await db.removeChannel(realtimeChannel);
        }

        const { error } = await db.auth.signOut();

        if (error) throw error;

        window.location.replace("./login.html");

    } catch (error) {
        showToast("登出失敗：" + error.message, true);
    }
};


// ============================================
// 啟動館務管理室
// ============================================

async function initialize() {

    try {

        const valid = await verifySession();

        if (!valid) return;

        applyPermissions();

        await loadData();

        $("loading-screen").hidden = true;
        $("admin-app").hidden = false;

        navigate("dashboard");

        subscribeRealtime();

        // 即時連線之外的備援更新及權限檢查
        setInterval(loadData, 15000);

        window.addEventListener("focus", loadData);

        db.auth.onAuthStateChange(event => {

            if (event === "SIGNED_OUT") {
                window.location.replace("./login.html");
            }
        });

    } catch (error) {

        console.error(error);

        $("loading-screen").innerHTML = `
            <i class="fa-solid fa-circle-exclamation"></i>
            <h2>無法開啟館務管理室</h2>
            <p>${E(error.message)}</p>
            <a href="./login.html">返回登入頁面</a>
        `;
    }
}

initialize();
