// ===================================================
// 白鴉之憩 The White Raven's Rest
// 前台資料庫整合系統 V1.0
// ===================================================

(function () {

    "use strict";

    const $ = id => document.getElementById(id);

    // 前台使用獨立的訪客連線。
    // 即使員工已登入，公開菜單仍只讀取上架資料。

    const publicDB = window.supabase.createClient(
        "https://kxxxhctceuovntfvqloz.supabase.co",
        "sb_publishable_vltDGrMIiYnzEu3WnB-gwQ_ePzbiTuG",
        {
            auth: {
                persistSession: false,
                autoRefreshToken: false,
                detectSessionInUrl: false,
                storageKey: "white-raven-public"
            }
        }
    );

    const staffDB = window.ravenDB;

    const originalMenu = new Map(
        menuData.map(item => [item.id, item])
    );

    const originalRenderItem = renderSingleItemHTML;

    let menuReady = false;
    let menuLoading = false;
    let staffLoading = false;
    let orderSubmitting = false;
    let reservationSubmitting = false;
    let loginSubmitting = false;
    let reservationPreorder = false;

    let publicChannel = null;

    // ===================================================
    // 基礎工具
    // ===================================================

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

    function safeURL(value) {

        try {

            const url = new URL(value);

            return url.protocol === "https:"
                ? url.href
                : "";

        } catch {

            return "";

        }

    }

    function formatGil(value) {

        return Number(value || 0)
            .toLocaleString("zh-TW") + " Gil";

    }

    function getCartItems() {

        return Object.values(orderCart).map(entry => ({
            menu_item_id: entry.item.id,
            quantity: entry.qty
        }));

    }

    function getCartTotal() {

        return Object.values(orderCart).reduce(
            (sum, entry) =>
                sum + entry.item.gil * entry.qty,
            0
        );

    }

    function getToday() {

        const parts = new Intl.DateTimeFormat("en", {
            timeZone: "Asia/Taipei",
            year: "numeric",
            month: "2-digit",
            day: "2-digit"
        }).formatToParts(new Date());

        const values = Object.fromEntries(
            parts.map(p => [p.type, p.value])
        );

        return (
            values.year + "-" +
            values.month + "-" +
            values.day
        );

    }

    async function request(query) {

        const { data, error } = await query;

        if (error) throw error;

        return data;

    }

    // ===================================================
    // 新增前台整合樣式
    // ===================================================

    const style = document.createElement("style");

    style.textContent = `

        .raven-modal {
            width: min(460px, calc(100vw - 32px));
            max-height: 90vh;
            overflow-y: auto;
            padding: 30px;
            border: 2px solid #99723B;
            border-radius: 5px;
            color: #21130B;
            background:
                radial-gradient(
                    ellipse at center,
                    #EFE2C6,
                    #C5A56F
                );
            box-shadow:
                0 25px 80px rgba(0,0,0,.6),
                inset 0 0 40px rgba(99,70,30,.16);
            font-family: "Noto Serif TC", serif;
        }

        .raven-modal::backdrop {
            background: rgba(25,15,9,.78);
            backdrop-filter: blur(4px);
        }

        .raven-modal-header {
            text-align: center;
            margin-bottom: 23px;
        }

        .raven-modal-emblem {
            width: 64px;
            height: 64px;
            border: 1px solid #99723B;
            border-radius: 50%;
            margin: 0 auto 14px;
            display: grid;
            place-items: center;
            font-size: 30px;
            color: #63461E;
        }

        .raven-modal-header h2 {
            color: #21130B;
            font-size: 25px;
            font-weight: 900;
            letter-spacing: 4px;
            margin: 0 0 8px;
        }

        .raven-modal-header p {
            font-family: "Cinzel", serif;
            color: #63461E;
            font-size: 11px;
            letter-spacing: 1.5px;
        }

        .raven-modal-divider {
            display: flex;
            justify-content: center;
            align-items: center;
            gap: 12px;
            color: #8B261D;
            margin: 20px 0;
            font-size: 10px;
        }

        .raven-modal-divider::before,
        .raven-modal-divider::after {
            content: "";
            height: 1px;
            width: 75px;
            background: #99723B;
        }

        .raven-field {
            margin-bottom: 17px;
        }

        .raven-field label {
            display: block;
            margin-bottom: 8px;
            color: #452A1B;
            font-size: 13px;
            font-weight: 700;
        }

        .raven-field input,
        .raven-field textarea {
            display: block;
            width: 100%;
            padding: 12px;
            border: 1px solid #99723B;
            border-radius: 3px;
            outline: none;
            background: rgba(255,249,232,.75);
            color: #21130B;
            font-family: inherit;
            font-size: 16px;
        }

        .raven-field input:focus,
        .raven-field textarea:focus {
            border-color: #8B261D;
            box-shadow: 0 0 0 3px rgba(139,38,29,.1);
        }

        .raven-modal-button {
            width: 100%;
            padding: 13px;
            border: 1px solid #99723B;
            border-radius: 3px;
            color: #EFE2C6;
            background: linear-gradient(
                #8B261D,
                #5C150E
            );
            font-size: 14px;
            font-weight: 700;
            letter-spacing: 2px;
            cursor: pointer;
        }

        .raven-modal-button:hover {
            filter: brightness(1.1);
        }

        .raven-modal-button:disabled {
            opacity: .6;
            cursor: wait;
        }

        .raven-modal-cancel {
            display: block;
            margin: 15px auto 0;
            color: #694932;
            font-size: 13px;
            cursor: pointer;
        }

        .raven-modal-message {
            color: #8B261D;
            font-size: 13px;
            line-height: 1.8;
            text-align: center;
            margin-top: 12px;
            overflow-wrap: anywhere;
        }

        .raven-modal-note {
            color: #694932;
            font-size: 11px;
            line-height: 1.8;
            text-align: center;
            margin-top: 16px;
        }

        .raven-admin-entry {
            width: 100%;
            padding: 14px 16px;
            border: 1px solid #99723B;
            border-radius: 5px;
            background: linear-gradient(
                135deg,
                #8B261D,
                #5C150E
            );
            color: #EFE2C6;
            text-align: left;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            cursor: pointer;
            transition: filter .2s;
            margin-top: 18px;
        }

        .raven-admin-entry:hover {
            filter: brightness(1.13);
        }

        .raven-admin-entry strong {
            display: block;
            font-size: 14px;
            letter-spacing: 2px;
        }

        .raven-admin-entry small {
            display: block;
            font-family: "Cinzel", serif;
            font-size: 10px;
            letter-spacing: .5px;
            color: #DFC79B;
            margin-top: 4px;
        }

        .raven-order-submit {
            width: 100%;
            padding: 12px 8px;
            border: 1px solid #99723B;
            border-radius: 4px;
            background: #8B261D;
            color: #EFE2C6;
            font-size: 13px;
            font-weight: 700;
            letter-spacing: 1.5px;
            transition: background .2s;
            cursor: pointer;
        }

        .raven-order-submit:hover {
            background: #5C150E;
        }

        .raven-order-submit:disabled {
            opacity: .5;
            cursor: not-allowed;
        }

        .raven-order-summary {
            border: 1px solid #99723B;
            background: rgba(255,249,232,.45);
            padding: 12px;
            margin-bottom: 18px;
            font-size: 13px;
            line-height: 1.9;
            max-height: 200px;
            overflow-y: auto;
        }

        .raven-summary-row {
            display: flex;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 6px;
        }

        .raven-summary-total {
            margin-top: 10px;
            padding-top: 8px;
            border-top: 1px solid #99723B;
            color: #8B261D;
            font-weight: 700;
        }

        .raven-db-empty {
            padding: 28px 12px;
            text-align: center;
            color: #694932;
            font-size: 14px;
        }

        .raven-staff-status {
            display: inline-block;
            padding: 4px 12px;
            border: 1px solid currentColor;
            border-radius: 20px;
            font-size: 12px;
            margin: 9px 0;
        }

        .raven-staff-status.available {
            color: #3F6138;
            background: rgba(63,97,56,.07);
        }

        .raven-staff-status.busy {
            color: #8B261D;
            background: rgba(139,38,29,.07);
        }

        .raven-staff-status.off_duty {
            color: #694932;
        }

        .raven-staff-placeholder {
            width: 100%;
            height: 100%;
            display: grid;
            place-items: center;
            font-size: 45px;
            color: #99723B;
        }

        .raven-preorder {
            margin: 12px 0;
            padding: 10px;
            border: 1px solid #99723B;
            background: rgba(239,226,198,.7);
            font-size: 13px;
            color: #452A1B;
        }

        .raven-preorder label {
            display: flex;
            align-items: center;
            gap: 8px;
            cursor: pointer;
        }

        .raven-preorder input {
            accent-color: #8B261D;
        }

        @media (max-width: 480px) {

            .raven-modal {
                padding: 23px 20px;
            }

            .raven-modal-header h2 {
                font-size: 22px;
            }

        }

    `;

    document.head.appendChild(style);


    // ===================================================
    // 員工登入入口
    // ===================================================

    function createAdminEntry() {

        const nav = document.querySelector(
            "#grimoire-drawer nav"
        );

        if (!nav || $("raven-admin-entry")) return;

        const button = document.createElement("button");

        button.id = "raven-admin-entry";
        button.type = "button";
        button.className = "raven-admin-entry";

        button.innerHTML = `

            <div style="display:flex;align-items:center;gap:12px;">

                <i class="fa-solid fa-key"
                   style="color:#C49A5B;font-size:19px;">
                </i>

                <div>
                    <strong>館務管理室</strong>
                    <small>Tavern Administration</small>
                </div>

            </div>

            <i class="fa-solid fa-lock"
               style="color:#C49A5B;font-size:12px;">
            </i>

        `;

        nav.appendChild(button);

        button.addEventListener("click", openStaffLogin);

    }


    // ===================================================
    // 原網頁內員工登入視窗
    // ===================================================

    function createLoginModal() {

        const dialog = document.createElement("dialog");

        dialog.id = "raven-login-dialog";
        dialog.className = "raven-modal";

        dialog.innerHTML = `

            <div class="raven-modal-header">

                <div class="raven-modal-emblem">
                    <i class="fa-solid fa-crow"></i>
                </div>

                <h2>館務管理室</h2>

                <p>TAVERN ADMINISTRATION</p>

            </div>

            <div class="raven-modal-divider">◆</div>

            <form id="raven-login-form">

                <div class="raven-field">

                    <label for="raven-login-name">
                        員工名稱
                    </label>

                    <input
                        id="raven-login-name"
                        type="text"
                        placeholder="輸入您的中文角色名稱"
                        autocomplete="username"
                        maxlength="100"
                        required
                    >

                </div>

                <div class="raven-field">

                    <label for="raven-login-password">
                        登入密碼
                    </label>

                    <input
                        id="raven-login-password"
                        type="password"
                        placeholder="輸入您的登入密碼"
                        autocomplete="current-password"
                        required
                    >

                </div>

                <button
                    class="raven-modal-button"
                    id="raven-login-submit"
                    type="submit">

                    <i class="fa-solid fa-key"></i>
                    進入館務管理室

                </button>

                <div
                    id="raven-login-message"
                    class="raven-modal-message"
                    role="status"
                    aria-live="polite">
                </div>

            </form>

            <button
                id="raven-login-close"
                class="raven-modal-cancel"
                type="button">

                返回酒館

            </button>

            <div class="raven-modal-note">

                <i class="fa-solid fa-shield-halved"></i>

                僅供白鴉之憩授權員工使用

            </div>

        `;

        document.body.appendChild(dialog);

        $("raven-login-close").onclick = () => {

            if (!loginSubmitting) dialog.close();

        };

        dialog.addEventListener("cancel", event => {

            if (loginSubmitting) event.preventDefault();

        });

        dialog.addEventListener("close", () => {

            $("raven-login-password").value = "";
            $("raven-login-message").textContent = "";

        });

        $("raven-login-form").addEventListener(
            "submit",
            handleStaffLogin
        );

    }

    async function verifyStaffAccount(userId) {

        const account = await request(
            staffDB.from("staff_accounts")
                .select("role,is_active")
                .eq("user_id", userId)
                .maybeSingle()
        );

        return Boolean(
            account?.is_active &&
            ["owner", "manager", "staff"]
                .includes(account.role)
        );

    }

    async function openStaffLogin() {

        closeGrimoireDrawer();

        try {

            const { data } =
                await staffDB.auth.getSession();

            if (data.session) {

                const valid = await verifyStaffAccount(
                    data.session.user.id
                );

                if (valid) {

                    window.location.assign("./admin.html");
                    return;

                }

                await staffDB.auth.signOut();

            }

        } catch (error) {

            console.error(error);

        }

        if (!$("raven-login-dialog").open) {

            $("raven-login-dialog").showModal();

        }

    }

    async function handleStaffLogin(event) {

        event.preventDefault();

        if (loginSubmitting) return;

        const name = $("raven-login-name")
            .value.trim();

        const password =
            $("raven-login-password").value;

        const message = $("raven-login-message");
        const button = $("raven-login-submit");

        message.textContent = "";

        if (
            !Object.prototype.hasOwnProperty.call(
                window.RAVEN_ACCOUNTS,
                name
            )
        ) {

            message.textContent =
                "員工名稱或密碼不正確。";

            return;

        }

        loginSubmitting = true;
        button.disabled = true;
        button.textContent = "正在驗證身分...";

        try {

            const { data, error } =
                await staffDB.auth.signInWithPassword({

                    email: window.RAVEN_ACCOUNTS[name],
                    password: password

                });

            if (error || !data.user) {

                throw new Error("LOGIN_FAILED");

            }

            const valid = await verifyStaffAccount(
                data.user.id
            );

            if (!valid) {

                await staffDB.auth.signOut();

                message.textContent =
                    "此帳號尚未取得權限，或已被停用。";

                return;

            }

            $("raven-login-password").value = "";

            button.textContent = "登入成功";

            window.location.assign("./admin.html");

        } catch (error) {

            console.error(error);

            try {

                await staffDB.auth.signOut();

            } catch (_) {}

            message.textContent =
                "登入失敗，請確認員工名稱及密碼。";

        } finally {

            loginSubmitting = false;
            button.disabled = false;

            button.innerHTML = `
                <i class="fa-solid fa-key"></i>
                進入館務管理室
            `;

        }

    }


    // ===================================================
    // 菜單卡片
    // 保留原本餐點的 SVG 圖示及排版
    // ===================================================

    renderSingleItemHTML = function (item) {

        return originalRenderItem({

            ...item,

            id: E(item.id),
            name: E(item.name),
            enName: E(item.enName),
            badge: E(item.badge),
            desc: E(item.desc)

        });

    };


    // ===================================================
    // 從 Supabase 讀取正式菜單
    // ===================================================

    async function loadPublicMenu() {

        if (menuLoading) return false;

        menuLoading = true;

        try {

            const rows = await request(

                publicDB.from("menu_items")
                    .select(`
                        id,
                        category_id,
                        name,
                        en_name,
                        description,
                        badge,
                        price,
                        image_url,
                        sort_order
                    `)
                    .eq("is_available", true)
                    .order("sort_order")

            );

            const items = (rows || []).filter(row =>

                /^[a-zA-Z0-9_-]+$/.test(row.id)
                &&
                ["food", "drinks", "sets"]
                    .includes(row.category_id)

            ).map(row => {

                const original = originalMenu.get(row.id);
                const imageURL = safeURL(row.image_url);

                let imageMarkup;

                if (imageURL) {

                    imageMarkup = `

                        <img
                            src="${E(imageURL)}"
                            alt="${E(row.name)}"
                            class="w-full h-full object-cover rounded"
                            loading="lazy"
                        >

                    `;

                } else if (original?.iconSvg) {

                    imageMarkup = original.iconSvg;

                } else {

                    imageMarkup = `

                        <div
                            class="w-full h-full flex items-center justify-center text-parchment-light">

                            <i class="fa-solid ${
                                row.category_id === "drinks"
                                    ? "fa-wine-glass"
                                    : "fa-utensils"
                            }"></i>

                        </div>

                    `;

                }

                return {

                    id: row.id,
                    category: row.category_id,
                    name: row.name,
                    enName: row.en_name || "",
                    badge: row.badge || "",
                    gil: Number(row.price),
                    desc: row.description || "",

                    iconBg:
                        original?.iconBg ||
                        "linear-gradient(135deg,#99723B,#452A1B)",

                    iconSvg: imageMarkup

                };

            });

            // 更新原網站使用的 menuData 陣列

            menuData.splice(
                0,
                menuData.length,
                ...items
            );

            // 同步購物車價格及上下架狀態

            let cartChanged = false;

            Object.keys(orderCart).forEach(id => {

                const current = items.find(
                    item => item.id === id
                );

                if (!current) {

                    delete orderCart[id];
                    cartChanged = true;

                } else {

                    if (
                        orderCart[id].item.gil
                        !== current.gil
                    ) {

                        cartChanged = true;

                    }

                    orderCart[id].item = current;

                }

            });

            menuReady = true;

            renderMenu();
            renderOrder();
            updatePreorderSummary();

            if (cartChanged) {

                showToast(
                    "酒單已更新，請重新確認點餐內容。"
                );

            }

            return true;

        } catch (error) {

            console.error("菜單載入失敗", error);

            if (!menuReady) {

                menuData.splice(0, menuData.length);

                menuContainer.innerHTML = `

                    <div class="raven-db-empty">

                        酒單暫時無法取得，請稍後重新整理。

                    </div>

                `;

                menuCountLabel.textContent = "酒單載入失敗";

            }

            return false;

        } finally {

            menuLoading = false;

        }

    }


    // ===================================================
    // 安全渲染購物車
    // ===================================================

    renderOrder = function () {

        const entries = Object.values(orderCart);

        const totalQty = entries.reduce(
            (sum, entry) => sum + entry.qty,
            0
        );

        quickOrderPill.classList.toggle(
            "hidden",
            totalQty === 0
        );

        quickOrderPill.classList.toggle(
            "flex",
            totalQty > 0
        );

        quickOrderCount.textContent = totalQty;

        const submitButton = $("raven-order-button");

        if (submitButton) {

            submitButton.disabled =
                !menuReady || totalQty === 0;

        }

        if (!entries.length) {

            orderListEl.innerHTML = `

                <p class="text-center text-ink-muted text-sm italic py-10">

                    羊皮筆記尚為空白⋯⋯<br>

                    請從左側酒單挑選心儀的佳餚。

                </p>

            `;

            totalGilEl.textContent = "0 Gil";

            updatePreorderSummary();

            return;

        }

        orderListEl.innerHTML = entries.map(
            ({ item, qty }) => `

                <div class="flex items-center justify-between gap-2 bg-parchment-light/90 px-3 py-2 rounded border border-bronze/55 text-sm">

                    <div class="min-w-0 flex-1">

                        <p class="font-bold text-ink truncate">
                            ${E(item.name)}
                        </p>

                        <p class="text-xs text-ink-muted font-display">
                            ${formatGil(item.gil)} × ${qty}
                        </p>

                    </div>

                    <div class="flex items-center gap-1.5 shrink-0">

                        <button
                            type="button"
                            data-cart-id="${E(item.id)}"
                            data-cart-delta="-1"
                            class="w-6 h-6 rounded border border-bronze/75 text-ink hover:bg-parchment-dark text-xs">

                            −

                        </button>

                        <span class="w-5 text-center font-bold text-ink text-xs">
                            ${qty}
                        </span>

                        <button
                            type="button"
                            data-cart-id="${E(item.id)}"
                            data-cart-delta="1"
                            class="w-6 h-6 rounded border border-bronze/75 text-ink hover:bg-parchment-dark text-xs">

                            +

                        </button>

                    </div>

                </div>

            `
        ).join("");

        totalGilEl.textContent =
            formatGil(getCartTotal());

        orderListEl
            .querySelectorAll("[data-cart-id]")
            .forEach(button => {

                button.onclick = () => {

                    window.updateOrderQty(
                        button.dataset.cartId,
                        Number(button.dataset.cartDelta)
                    );

                };

            });

        updatePreorderSummary();

    };


    // ===================================================
    // 管理餐點加入購物車
    // ===================================================

    window.addToOrder = function (id) {

        if (!menuReady) {

            showToast("酒單尚未載入完成。");
            return;

        }

        const item = menuData.find(
            m => m.id === id
        );

        if (!item) {

            showToast("此餐點目前未上架。");
            return;

        }

        if (!orderCart[id]) {

            orderCart[id] = {

                item: item,
                qty: 1

            };

        } else {

            if (orderCart[id].qty >= 99) {

                showToast("每道餐點最多可點選 99 份。");
                return;

            }

            orderCart[id].qty++;

        }

        renderOrder();

        showToast(
            "已將「" + item.name + "」加入點餐筆記"
        );

    };

    window.updateOrderQty = function (id, delta) {

        if (!orderCart[id]) return;

        const entry = orderCart[id];

        if (entry.qty + delta > 99) {

            showToast("每道餐點最多可點選 99 份。");
            return;

        }

        entry.qty += delta;

        if (entry.qty <= 0) {

            delete orderCart[id];

        }

        renderOrder();

    };


    // ===================================================
    // 新增正式點餐按鈕
    // ===================================================

    function createOrderButton() {

        const oldCopyButton = $("copy-rp-order-btn");

        if (!oldCopyButton) return;

        const button = document.createElement("button");

        button.id = "raven-order-button";
        button.type = "button";
        button.className = "raven-order-submit";

        button.innerHTML = `

            <i class="fa-solid fa-seal"></i>

            正式送出點餐單

        `;

        button.disabled = true;

        oldCopyButton.before(button);

        button.addEventListener(
            "click",
            openOrderModal
        );

    }


    // ===================================================
    // 正式點餐視窗
    // ===================================================

    function createOrderModal() {

        const dialog = document.createElement("dialog");

        dialog.id = "raven-order-dialog";
        dialog.className = "raven-modal";

        dialog.innerHTML = `

            <div class="raven-modal-header">

                <div class="raven-modal-emblem">

                    <i class="fa-solid fa-scroll"></i>

                </div>

                <h2>旅人點餐契書</h2>

                <p>ORDER CONFIRMATION</p>

            </div>

            <div class="raven-modal-divider">◆</div>

            <div
                id="raven-order-summary"
                class="raven-order-summary">
            </div>

            <form id="raven-order-form">

                <div class="raven-field">

                    <label for="raven-customer-name">
                        旅人角色名稱
                    </label>

                    <input
                        id="raven-customer-name"
                        type="text"
                        placeholder="請輸入完整遊戲角色名稱"
                        maxlength="100"
                        required
                    >

                </div>

                <div class="raven-field">

                    <label for="raven-customer-notes">
                        點餐備註
                    </label>

                    <textarea
                        id="raven-customer-notes"
                        rows="3"
                        maxlength="1000"
                        placeholder="座位位置、特殊需求等">
                    </textarea>

                </div>

                <button
                    id="raven-order-confirm"
                    class="raven-modal-button"
                    type="submit">

                    <i class="fa-solid fa-stamp"></i>

                    確認送出訂單

                </button>

                <div
                    id="raven-order-message"
                    class="raven-modal-message"
                    role="status"
                    aria-live="polite">
                </div>

            </form>

            <button
                id="raven-order-close"
                class="raven-modal-cancel"
                type="button">

                返回點餐筆記

            </button>

            <div class="raven-modal-note">

                送出後，酒館侍者將為您處理餐點。

            </div>

        `;

        document.body.appendChild(dialog);

        $("raven-order-close").onclick = () => {

            if (!orderSubmitting) dialog.close();

        };

        dialog.addEventListener("cancel", event => {

            if (orderSubmitting) event.preventDefault();

        });

        $("raven-order-form").addEventListener(
            "submit",
            submitOrder
        );

    }

    function renderOrderSummary() {

        $("raven-order-summary").innerHTML =

            Object.values(orderCart).map(entry => `

                <div class="raven-summary-row">

                    <span>
                        ${E(entry.item.name)} × ${entry.qty}
                    </span>

                    <strong>
                        ${formatGil(
                            entry.item.gil * entry.qty
                        )}
                    </strong>

                </div>

            `).join("")

            + `

                <div class="raven-summary-row raven-summary-total">

                    <span>總計</span>

                    <strong>
                        ${formatGil(getCartTotal())}
                    </strong>

                </div>

            `;

    }

    function openOrderModal() {

        if (!menuReady || !getCartItems().length) {

            showToast("請先選擇餐點。");
            return;

        }

        renderOrderSummary();

        $("raven-order-message").textContent = "";

        $("raven-order-dialog").showModal();

    }


    // ===================================================
    // 正式將訂單送至 Supabase
    // ===================================================

    async function submitOrder(event) {

        event.preventDefault();

        if (orderSubmitting) return;

        const name = $("raven-customer-name")
            .value.trim();

        const notes = $("raven-customer-notes")
            .value.trim();

        const message = $("raven-order-message");
        const button = $("raven-order-confirm");

        if (!name || !getCartItems().length) {

            message.textContent =
                "請完整填寫資料並選擇餐點。";

            return;

        }

        orderSubmitting = true;
        button.disabled = true;

        button.textContent = "正在傳送點餐契書...";

        message.textContent = "";

        try {

            const previousCart = JSON.stringify(
                getCartItems()
            );

            const previousTotal = getCartTotal();

            const refreshed = await loadPublicMenu();

            if (!refreshed) {

                throw new Error("無法確認最新酒單");

            }

            if (
                previousCart !== JSON.stringify(getCartItems())
                ||
                previousTotal !== getCartTotal()
            ) {

                renderOrderSummary();

                message.textContent =
                    "餐點價格或供應狀態已更新，請再次確認。";

                return;

            }

            const data = await request(

                publicDB.rpc("create_order", {

                    p_customer_name: name,
                    p_items: getCartItems(),
                    p_notes: notes

                })

            );

            if (!data?.success) {

                throw new Error("訂單未能成立");

            }

            orderCart = {};
            reservationPreorder = false;

            renderOrder();

            $("raven-order-dialog").close();

            $("raven-customer-notes").value = "";

            showToast(

                "訂單 #" + data.order_number +
                " 已成功送出！總計 " +
                formatGil(data.total_price)

            );

        } catch (error) {

            console.error(error);

            message.textContent =
                "送單失敗：" + error.message +
                "。請確認是否成功送出後再試。";

        } finally {

            orderSubmitting = false;
            button.disabled = false;

            button.innerHTML = `

                <i class="fa-solid fa-stamp"></i>

                確認送出訂單

            `;

        }

    }


    // ===================================================
    // 正式駐館人員資料
    // ===================================================

    const staffSection = $("page-staff");

const staffGrid = staffSection?.querySelector(".grid");

    function renderStaffCard(person) {

        const imageURL = safeURL(person.image_url);

        const cropValue = (value, min, max, fallback) => {
            const n = value == null ? fallback : Number(value);
            return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
        };
        const x = cropValue(person.image_position_x, 0, 100, 50);
        const y = cropValue(person.image_position_y, 0, 100, 50);
        const zoom = cropValue(person.image_zoom, 100, 250, 100) / 100;


        const status = [
            "available",
            "busy",
            "off_duty"
        ].includes(person.service_status)
            ? person.service_status
            : "off_duty";

        const statusName = {

            available: "服務中",
            busy: "忙碌中",
            off_duty: "未上班"

        }[status];

        const portrait = imageURL

            ? `

                <img
                    src="${E(imageURL)}"
                    alt="${E(person.name)}"
                    class="w-full h-full object-cover"
                    style="object-position: ${x}% ${y}%; transform-origin: ${x}% ${y}%; transform: scale(${zoom});"
                    loading="lazy"
                >

            `

            : `

                <div class="raven-staff-placeholder">

                    <i class="fa-solid fa-user"></i>

                </div>

            `;

        return `

            <article class="manuscript-card rounded-lg p-6 sm:p-8 text-center flex flex-col items-center hover:-translate-y-1 transition-transform duration-300">

                <span class="brass-rivet top-2 left-2"></span>

                <span class="brass-rivet top-2 right-2"></span>

                <div class="w-36 h-44 rounded-[50%] border-2 border-bronze p-2 bg-parchment-light shadow-inner mb-5 relative">

                    <div class="w-full h-full rounded-[50%] border border-wax/40 overflow-hidden bg-parchment-dark/60 flex items-center justify-center">

                        ${portrait}

                    </div>

                    <span class="absolute -bottom-2.5 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-ink text-parchment-light text-[11px] tracking-widest whitespace-nowrap border border-bronze">

                        ${E(person.title || "駐館人員")}

                    </span>

                </div>

                <h3 class="text-xl sm:text-2xl font-bold text-ink tracking-wider mt-2">

                    ${E(person.name)}

                </h3>

                ${person.en_name || person.en_title ? `

                    <p class="font-display text-xs tracking-[0.2em] text-bronze-dark uppercase mt-2">

                        ${E(
                            [
                                person.en_name,
                                person.en_title
                            ].filter(Boolean).join(" · ")
                        )}

                    </p>

                ` : ""}

                <span class="raven-staff-status ${status}">

                    ${statusName}

                </span>

                ${person.biography ? `

                    <p class="text-ink-light text-sm sm:text-base leading-relaxed flex-1 whitespace-pre-line">

                        ${E(person.biography)}

                    </p>

                ` : ""}

                ${person.quote ? `

                    <div class="mt-5 pt-3 border-t border-bronze/35 w-full text-xs text-wax font-semibold tracking-wider">

                        「${E(person.quote)}」

                    </div>

                ` : ""}

            </article>

        `;

    }

    async function loadPublicStaff() {

        if (!staffGrid || staffLoading) return;

        staffLoading = true;

        try {

            const people = await request(

                publicDB.from("staff_members")
                    .select(`
                        id,
                        name,
                        en_name,
                        title,
                        en_title,
                        biography,
                        quote,
                        image_url,
                        image_position_x,
                        image_position_y,
                        image_zoom,
                        service_status,
                        sort_order
                    `)
                    .eq("is_published", true)
                    .order("sort_order")

            );

            const subtitle = staffSection.querySelector(
                "h2 + p"
            );

            if (subtitle) {

                subtitle.textContent =

                    "守護奧丁海霧村 10區 7號這座臨海酒館的駐館人員";

            }

            staffGrid.className =
                "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8";

            staffGrid.innerHTML = people?.length

                ? people.map(renderStaffCard).join("")

                : `

                    <div class="raven-db-empty col-span-full">

                        駐館人員名冊目前尚未公開。

                    </div>

                `;

        } catch (error) {

            console.error("員工資料載入失敗", error);

            staffGrid.innerHTML = `

                <div class="raven-db-empty col-span-full">

                    駐館人員名冊暫時無法取得。

                </div>

            `;

        } finally {

            staffLoading = false;

        }

    }


    // ===================================================
    // 席位預約與預點餐點
    // ===================================================

    function createPreorderOption() {

        const notes = $("res-notes");

        if (!notes) return;

        const wrapper = document.createElement("div");

        wrapper.className = "raven-preorder";

        wrapper.innerHTML = `

            <label>

                <input
                    type="checkbox"
                    id="raven-reservation-preorder"
                >

                同時預點目前點餐筆記中的餐點

            </label>

            <div
                id="raven-preorder-summary"
                style="margin-top:8px;">
            </div>

        `;

        notes.after(wrapper);

        $("raven-reservation-preorder").onchange =
            event => {

                reservationPreorder =
                    event.target.checked;

                updatePreorderSummary();

            };

        updatePreorderSummary();

    }

    function updatePreorderSummary() {

        const checkbox =
            $("raven-reservation-preorder");

        const summary =
            $("raven-preorder-summary");

        if (!checkbox || !summary) return;

        const entries = Object.values(orderCart);

        if (!entries.length) {

            reservationPreorder = false;

            checkbox.checked = false;
            checkbox.disabled = true;

            summary.textContent = "目前沒有預點餐點。";

            return;

        }

        checkbox.disabled = false;

        checkbox.checked = reservationPreorder;

        summary.textContent = entries.map(

            entry =>
                entry.item.name + " ×" + entry.qty

        ).join("、") + "（" +

            formatGil(getCartTotal()) + "）";

    }


    // ===================================================
    // 取代原本的帶入預約功能
    // ===================================================

    const reserveCartButton = $("send-to-reserve-btn");

    if (reserveCartButton) {

        reserveCartButton.addEventListener(

            "click",

            event => {

                event.preventDefault();
                event.stopImmediatePropagation();

                reservationPreorder =
                    getCartItems().length > 0;

                updatePreorderSummary();

                window.navigateTo("reserve");

                showToast(

                    reservationPreorder

                        ? "餐點已帶入席位預約契書"

                        : "請填寫席位預約契書"

                );

            },

            true

        );

    }


    // ===================================================
    // 正式席位預約
    // 攔截原有的前台模擬提交功能
    // ===================================================

    const reservationForm = $("reservation-form");

    if (reservationForm) {

        reservationForm.addEventListener(

            "submit",

            async event => {

                event.preventDefault();
                event.stopImmediatePropagation();

                if (reservationSubmitting) return;

                const name = $("guest-name")
                    .value.trim();

                const contact = $("guest-contact")
                    .value.trim();

                const date = $("res-date").value;

                const originalTime =
                    $("res-time").value;

                const time = originalTime
                    .match(/^\\d{2}:\\d{2}/)?.[0];

                const guestText =
                    $("res-guests").value;

                const guestCount =
                    parseInt(guestText, 10);

                const zone = $("res-zone").value;

                const notes = $("res-notes")
                    .value.trim();

                if (
                    !name ||
                    !contact ||
                    !date ||
                    !time ||
                    !guestCount
                ) {

                    showToast(
                        "請完整填寫席位預約資料。"
                    );

                    return;

                }

                if (date < getToday()) {

                    showToast(
                        "無法預約已經過去的日期。"
                    );

                    return;

                }

                const button = reservationForm.querySelector(
                    'button[type="submit"]'
                );

                const originalButton =
                    button.innerHTML;

                reservationSubmitting = true;

                button.disabled = true;

                button.textContent =
                    "正在傳送席位預約契書...";

                try {

                    if (reservationPreorder) {

                        const before = JSON.stringify(
                            getCartItems()
                        );

                        const totalBefore = getCartTotal();

                        if (!await loadPublicMenu()) {

                            throw new Error("無法確認預點餐點");

                        }

                        if (
                            before !== JSON.stringify(getCartItems())
                            ||
                            totalBefore !== getCartTotal()
                        ) {

                            throw new Error(
                                "預點餐點已更新，請重新確認"
                            );

                        }

                    }

                    const items = reservationPreorder
                        ? getCartItems()
                        : [];

                    const preorderNames = reservationPreorder
                        ? Object.values(orderCart)
                            .map(entry =>
                                entry.item.name +
                                " ×" + entry.qty
                            ).join("、")
                        : "";

                    const result = await request(

                        publicDB.rpc("create_reservation", {

                            p_customer_name: name,
                            p_contact: contact,
                            p_date: date,
                            p_time: time + ":00",
                            p_guest_count: guestCount,
                            p_seat_area: zone,
                            p_notes: notes,
                            p_items: items

                        })

                    );

                    if (!result?.success) {

                        throw new Error(
                            "席位預約未能送出"
                        );

                    }

                    showReservationReceipt({

                        number:
                            result.reservation_number,

                        name: name,
                        contact: contact,
                        date: date,
                        time: originalTime,
                        guests: guestText,
                        zone: zone,
                        notes: notes,
                        preorderNames: preorderNames

                    });

                    if (items.length) {

                        orderCart = {};

                    }

                    reservationPreorder = false;

                    renderOrder();

                    showToast(

                        "預約 #" +
                        result.reservation_number +
                        " 已送出，等待酒館確認。"

                    );

                } catch (error) {

                    console.error(error);

                    showToast(

                        "預約失敗：" + error.message

                    );

                } finally {

                    reservationSubmitting = false;

                    button.disabled = false;
                    button.innerHTML = originalButton;

                }

            },

            true

        );

    }


    // ===================================================
    // 預約憑證與原始火漆動畫
    // ===================================================

    function showReservationReceipt(data) {

        const receipt = $("reservation-receipt");

        const heading = receipt.querySelector("h3");

        const description =
            heading?.nextElementSibling;

        if (heading) {

            heading.textContent =
                "席位預約契書已送出";

        }

        if (description) {

            description.textContent =

                "白鴉信使已將您的預約送交掌櫃，請等待酒館確認席位。";

        }

        const details = [

            ["預約編號", "#" + data.number],
            ["預約狀態", "等待酒館確認"],
            ["冒險者名號", data.name],
            ["聯絡憑證", data.contact],
            ["造訪日期", data.date],
            ["抵達時段", data.time],
            ["同行人數", data.guests],
            ["座位偏好", data.zone]

        ];

        if (data.preorderNames) {

            details.push([
                "預點餐點",
                data.preorderNames
            ]);

        }

        if (data.notes) {

            details.push([
                "特殊備註",
                data.notes
            ]);

        }

        $("receipt-details").innerHTML = details.map(
            ([label, value]) => `

                <div class="flex justify-between gap-3 border-b border-bronze/35 pb-1.5">

                    <span class="text-ink-muted">
                        ${E(label)}：
                    </span>

                    <span class="font-medium text-right break-words">
                        ${E(value)}
                    </span>

                </div>

            `
        ).join("");

        reservationForm.classList.add("hidden");

        receipt.classList.remove("hidden");

        const seal = $("wax-seal-badge");

        if (seal) {

            seal.classList.remove("animate-stamp");

            void seal.offsetWidth;

            seal.classList.add("animate-stamp");

        }

    }


    // ===================================================
    // 資料即時同步
    // ===================================================

    function startRealtime() {

        let menuTimer;
        let staffTimer;

        publicChannel = publicDB.channel(
            "white-raven-public-updates"
        );

        ["menu_items", "menu_categories"].forEach(table => {

            publicChannel.on(

                "postgres_changes",

                {

                    event: "*",
                    schema: "public",
                    table: table

                },

                () => {

                    clearTimeout(menuTimer);

                    menuTimer = setTimeout(
                        loadPublicMenu,
                        300
                    );

                }

            );

        });

        publicChannel.on(

            "postgres_changes",

            {

                event: "*",
                schema: "public",
                table: "staff_members"

            },

            () => {

                clearTimeout(staffTimer);

                staffTimer = setTimeout(
                    loadPublicStaff,
                    300
                );

            }

        );

        publicChannel.subscribe();

        // Realtime 備援機制。
        // 若下架資料的 RLS 阻擋即時事件，
        // 仍會透過定時同步更新。

        setInterval(() => {

            if (!document.hidden) {

                loadPublicMenu();
                loadPublicStaff();

            }

        }, 15000);

        window.addEventListener("focus", () => {

            loadPublicMenu();
            loadPublicStaff();

        });

    }


    // ===================================================
    // 初始化白鴉之憩
    // ===================================================

    async function initializeFrontend() {

        createAdminEntry();
        createLoginModal();
        createOrderButton();
        createOrderModal();
        createPreorderOption();

        // 清除原本的靜態展示餐點，
        // 避免顯示後台已下架的項目。

        menuData.splice(0, menuData.length);

        orderCart = {};

        menuContainer.innerHTML = `

            <div class="raven-db-empty">

                <i class="fa-solid fa-spinner fa-spin"></i>

                正在抄錄珍饈酒單...

            </div>

        `;

        menuCountLabel.textContent = "載入酒單中";

        if (staffGrid) {

            staffGrid.innerHTML = `

                <div class="raven-db-empty col-span-full">

                    正在查閱駐館人員名冊...

                </div>

            `;

        }

        const dateInput = $("res-date");

        if (dateInput) {

            dateInput.min = getToday();
            dateInput.value = getToday();

        }

        const resetButton =
            $("reset-reservation-btn");

        if (resetButton) {

            resetButton.textContent = "另行預約席次";

        }

        renderOrder();

        await Promise.all([

            loadPublicMenu(),
            loadPublicStaff()

        ]);

        startRealtime();

    }

    initializeFrontend().catch(error => {

        console.error(
            "白鴉之憩初始化失敗",
            error
        );

        showToast(
            "網站服務載入失敗，請重新整理。"
        );

    });

})();
