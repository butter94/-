// ==============================================
// 白鴉之憩 THE WHITE RAVEN'S REST
// 員工快速上下班系統 V1.0
// ==============================================

(function () {

    "use strict";

    const db = window.ravenDB;

    const dashboard =
        document.getElementById("page-dashboard");

    if (!db || !dashboard) return;

    if (document.getElementById("raven-duty-panel")) {
        return;
    }

    let currentStatus = null;

    let busy = false;

    let loading = false;

    const statuses = {

        available: {
            name: "服務中",
            description: "目前正在酒館提供服務。",
            color: "#52794A"
        },

        busy: {
            name: "忙碌中",
            description: "目前正在服務其他旅人。",
            color: "#B89136"
        },

        off_duty: {
            name: "未上班",
            description: "目前尚未開始館務服務。",
            color: "#938B7E"
        }

    };


    // ==========================================
    // 介面樣式
    // ==========================================

    const style = document.createElement("style");

    style.textContent = `

        #raven-duty-panel {
            margin: 0 0 24px;
            padding: 24px;
            border: 1px solid #99723B;
            border-radius: 5px;
            background: #FCF5E5;
            color: #38291D;
            box-shadow: 0 4px 15px rgba(56,41,29,.08);
        }

        #raven-duty-panel[hidden] {
            display: none !important;
        }

        .raven-duty-heading {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 15px;
            padding-bottom: 18px;
            margin-bottom: 18px;
            border-bottom: 1px solid #D4C29E;
        }

        .raven-duty-eyebrow {
            font-family: "Cinzel", serif;
            color: #99723B;
            font-size: 10px;
            letter-spacing: 3px;
        }

        .raven-duty-title {
            margin: 7px 0;
            font-size: 20px;
            font-weight: 800;
            letter-spacing: 3px;
            color: #38291D;
        }

        .raven-duty-description {
            font-size: 12px;
            color: #938067;
            line-height: 1.8;
        }

        .raven-duty-badge {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 9px 15px;
            border: 1px solid #D4C29E;
            border-radius: 4px;
            background: #F1E7D0;
            font-size: 13px;
            font-weight: 700;
        }

        .raven-duty-dot {
            width: 9px;
            height: 9px;
            border-radius: 50%;
            display: inline-block;
            background: #938B7E;
        }

        .raven-duty-actions {
            display: grid;
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 12px;
        }

        .raven-duty-button {
            position: relative;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 7px;
            min-height: 105px;
            padding: 15px 8px;
            border: 1px solid;
            border-radius: 5px;
            cursor: pointer;
            font: inherit;
            transition: all .2s ease;
        }

        .raven-duty-button i {
            font-size: 23px;
        }

        .raven-duty-button strong {
            font-size: 15px;
            letter-spacing: 2px;
        }

        .raven-duty-button small {
            font-size: 10px;
            letter-spacing: 1px;
            opacity: .8;
        }

        .raven-duty-button[data-duty="available"] {
            background: #DCE8D6;
            color: #365940;
            border-color: #A6B99D;
        }

        .raven-duty-button[data-duty="busy"] {
            background: #EFE2BD;
            color: #886625;
            border-color: #D0BC83;
        }

        .raven-duty-button[data-duty="off_duty"] {
            background: #E2DED6;
            color: #77736D;
            border-color: #B9B0A2;
        }

        .raven-duty-button.active {
            outline: 2px solid currentColor;
            outline-offset: -2px;
        }

        .raven-duty-button.active::after {
            content: "目前狀態";
            position: absolute;
            top: 7px;
            right: 7px;
            font-size: 9px;
            padding: 3px 5px;
            border-radius: 3px;
            background: rgba(255,255,255,.5);
        }

        .raven-duty-button:not(:disabled):hover {
            transform: translateY(-2px);
            filter: brightness(.97);
            box-shadow: 0 4px 12px rgba(56,41,29,.12);
        }

        .raven-duty-button:disabled {
            cursor: not-allowed;
        }

        .raven-duty-footer {
            display: flex;
            flex-wrap: wrap;
            justify-content: space-between;
            align-items: center;
            gap: 9px;
            margin-top: 15px;
            font-size: 11px;
            color: #938067;
            line-height: 1.8;
        }

        #raven-duty-message {
            margin-top: 12px;
            font-size: 12px;
            font-weight: 600;
            line-height: 1.7;
        }

        @media (max-width: 600px) {

            #raven-duty-panel {
                padding: 15px;
                margin-bottom: 16px;
            }

            .raven-duty-title {
                font-size: 17px;
            }

            .raven-duty-actions {
                gap: 7px;
            }

            .raven-duty-button {
                min-height: 94px;
                padding: 15px 5px;
            }

            .raven-duty-button strong {
                font-size: 13px;
                letter-spacing: 1px;
            }

            .raven-duty-button small {
                font-size: 8px;
            }

            .raven-duty-button.active::after {
                font-size: 7px;
                top: 5px;
                right: 5px;
            }

        }

    `;

    document.head.appendChild(style);


    // ==========================================
    // 建立館務總覽操作區
    // ==========================================

    const panel = document.createElement("section");

    panel.id = "raven-duty-panel";

    panel.hidden = true;

    panel.innerHTML = `

        <div class="raven-duty-heading">

            <div>

                <div class="raven-duty-eyebrow">
                    DUTY STATUS
                </div>

                <h2 class="raven-duty-title">
                    個人服務狀態
                </h2>

                <p class="raven-duty-description"
                   id="raven-duty-description">

                    正在讀取服務狀態...

                </p>

            </div>

            <div class="raven-duty-badge">

                <span class="raven-duty-dot"
                      id="raven-duty-dot">
                </span>

                <span id="raven-duty-status">
                    載入中
                </span>

            </div>

        </div>


        <div class="raven-duty-actions">

            <button type="button"
                    class="raven-duty-button"
                    data-duty="available"
                    disabled>

                <i class="fa-solid fa-circle-check"></i>

                <strong>上班</strong>

                <small>AVAILABLE</small>

            </button>


            <button type="button"
                    class="raven-duty-button"
                    data-duty="busy"
                    disabled>

                <i class="fa-solid fa-hourglass-half"></i>

                <strong>忙碌中</strong>

                <small>BUSY</small>

            </button>


            <button type="button"
                    class="raven-duty-button"
                    data-duty="off_duty"
                    disabled>

                <i class="fa-solid fa-moon"></i>

                <strong>下班</strong>

                <small>OFF DUTY</small>

            </button>

        </div>


        <div id="raven-duty-message"
             role="status"
             aria-live="polite">
        </div>


        <div class="raven-duty-footer">

            <span>

                <i class="fa-solid fa-circle-info"></i>

                服務狀態將同步至前臺駐館人員名冊。

            </span>

            <span>

                不影響預定排班紀錄

            </span>

        </div>

    `;


    // 插入歡迎區塊下方

    const welcomePanel = dashboard.querySelector(
        ".welcome-panel"
    );

    if (welcomePanel) {

        welcomePanel.insertAdjacentElement(
            "afterend",
            panel
        );

    } else {

        dashboard.prepend(panel);

    }


    const buttons = panel.querySelectorAll(
        "[data-duty]"
    );

    const message = document.getElementById(
        "raven-duty-message"
    );


    // ==========================================
    // 更新操作狀態
    // ==========================================

    function updateButtons() {

        buttons.forEach(button => {

            const active =
                button.dataset.duty === currentStatus;

            button.classList.toggle(
                "active",
                active
            );

            button.setAttribute(
                "aria-pressed",
                String(active)
            );

            button.disabled =
                busy || loading ||
                active || !currentStatus;

        });

    }


    function showMessage(text, error = false) {

        message.textContent = text;

        message.style.color = error
            ? "#903A34"
            : "#365940";

    }


    function renderStatus(status) {

        if (!Object.hasOwn(statuses, status)) {

            throw new Error("無法辨識服務狀態");

        }

        currentStatus = status;

        const info = statuses[status];

        document.getElementById(
            "raven-duty-status"
        ).textContent = info.name;

        document.getElementById(
            "raven-duty-status"
        ).style.color = info.color;

        document.getElementById(
            "raven-duty-description"
        ).textContent = info.description;

        document.getElementById(
            "raven-duty-dot"
        ).style.background = info.color;

        updateButtons();

    }


    // ==========================================
    // 讀取登入員工的服務狀態
    // ==========================================

    async function loadStatus() {

        if (busy || loading) return;

        loading = true;

        updateButtons();

        try {

            const { data, error } = await db.rpc(
                "raven_get_my_profile"
            );

            if (error) throw error;

            if (!data) {

                throw new Error(
                    "找不到員工資料"
                );

            }

            renderStatus(
                data.service_status || "off_duty"
            );

            panel.hidden = false;

            showMessage("");

        } catch (error) {

            currentStatus = null;

            console.error(
                "讀取員工服務狀態失敗：",
                error
            );

            panel.hidden = false;

            showMessage(
                error.message ||
                "無法讀取服務狀態",
                true
            );

        } finally {

            loading = false;

            updateButtons();

        }

    }


    // ==========================================
    // 切換員工上下班狀態
    // ==========================================

    async function setStatus(status) {

        if (
            busy ||
            loading ||
            !currentStatus ||
            !Object.hasOwn(statuses, status)
        ) return;

        busy = true;

        updateButtons();

        showMessage("正在更新服務狀態...");

        try {

            const { data, error } = await db.rpc(

                "raven_set_my_status",

                {
                    p_status: status
                }

            );

            if (error) throw error;

            if (data?.service_status !== status) {

                throw new Error(
                    "無法確認狀態已成功更新"
                );

            }

            renderStatus(data.service_status);

            showMessage(
                "已更新為「" +
                statuses[currentStatus].name +
                "」，前臺名冊將同步更新。"
            );

        } catch (error) {

            console.error(
                "服務狀態更新失敗：",
                error
            );

            showMessage(
                error.message ||
                "更新失敗，請稍後再試。",
                true
            );

        } finally {

            busy = false;

            updateButtons();

        }

    }


    // ==========================================
    // 綁定按鈕
    // ==========================================

    buttons.forEach(button => {

        button.addEventListener(

            "click",

            () => setStatus(
                button.dataset.duty
            )

        );

    });


    // ==========================================
    // 等待原本的後臺登入驗證完成
    // ==========================================

    const adminApp = document.getElementById(
        "admin-app"
    );

    function start() {

        loadStatus();

        // 定時同步店長協助修改的狀態

        window.setInterval(() => {

            if (!document.hidden) {

                loadStatus();

            }

        }, 15000);

        window.addEventListener(
            "focus",
            loadStatus
        );

    }

    if (adminApp && adminApp.hidden) {

        const observer = new MutationObserver(() => {

            if (!adminApp.hidden) {

                observer.disconnect();

                start();

            }

        });

        observer.observe(adminApp, {

            attributes: true,

            attributeFilter: ["hidden"]

        });

    } else if (adminApp) {

        start();

    }

})();
