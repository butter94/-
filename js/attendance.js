// ==================================================
// 白鴉之憩 THE WHITE RAVEN'S REST
// 員工自主排班系統 V1.0
// ==================================================

(function () {

    "use strict";

    const db = window.ravenDB;

    const $ = id => document.getElementById(id);

    const STATUS = {

        work: {
            label: "上班",
            short: "班",
            className: "work"
        },

        leave: {
            label: "請假",
            short: "假",
            className: "leave"
        },

        maybe: {
            label: "未確定",
            short: "?",
            className: "maybe"
        },

        none: {
            label: "未登記",
            short: "—",
            className: "neutral"
        }

    };

    const ROLES = {

        owner: "店長",
        manager: "管理員",
        staff: "員工"

    };

    const state = {

        user: null,
        account: null,
        profile: null,

        roster: [],
        schedules: [],
        days: {},

        year: 0,
        month: 0,

        tab: "personal",

        selected: null,

        loading: false,
        saving: false,

        channel: null

    };

    let messageTimer = null;
    let refreshTimer = null;
    let loadVersion = 0;


    // ==================================================
    // 基礎工具
    // ==================================================

    function escapeHTML(value) {

        return String(value ?? "").replace(

            /[&<>"']/g,

            character => ({

                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;"

            })[character]

        );

    }

    const E = escapeHTML;


    function pad(value) {

        return String(value).padStart(2, "0");

    }


    function getToday() {

        const parts = new Intl.DateTimeFormat(

            "en",

            {
                timeZone: "Asia/Taipei",
                year: "numeric",
                month: "2-digit",
                day: "2-digit"
            }

        ).formatToParts(new Date());

        const values = Object.fromEntries(

            parts.map(part => [
                part.type,
                part.value
            ])

        );

        return (
            values.year + "-" +
            values.month + "-" +
            values.day
        );

    }


    function dateString(year, month, day) {

        return (
            year + "-" +
            pad(month) + "-" +
            pad(day)
        );

    }


    function parseDate(value) {

        const [year, month, day] =
            value.split("-").map(Number);

        return new Date(
            Date.UTC(year, month - 1, day)
        );

    }


    function addDays(value, amount) {

        const date = parseDate(value);

        date.setUTCDate(
            date.getUTCDate() + amount
        );

        return dateString(

            date.getUTCFullYear(),
            date.getUTCMonth() + 1,
            date.getUTCDate()

        );

    }


    function monthLength() {

        return new Date(

            Date.UTC(
                state.year,
                state.month,
                0
            )

        ).getUTCDate();

    }


    function monthDates() {

        return Array.from(

            { length: monthLength() },

            (_, index) => dateString(

                state.year,
                state.month,
                index + 1

            )

        );

    }


    function monthRange() {

        return {

            start: dateString(
                state.year,
                state.month,
                1
            ),

            end: dateString(
                state.year,
                state.month,
                monthLength()
            )

        };

    }


    function weekday(value) {

        return parseDate(value).getUTCDay();

    }


    function weekdayLabel(value) {

        return [
            "日", "一", "二", "三",
            "四", "五", "六"
        ][weekday(value)];

    }


    function formatDate(value) {

        const [year, month, day] =
            value.split("-").map(Number);

        return (
            year + " 年 " +
            month + " 月 " +
            day + " 日（" +
            weekdayLabel(value) + "）"
        );

    }


    async function query(request) {

        const { data, error } = await request;

        if (error) {

            throw error;

        }

        return data;

    }


    function isOwner() {

        return state.account?.role === "owner";

    }


    function getDaySettings(date) {

        return state.days[date] || {

            work_date: date,
            is_open: true,
            is_locked: false,
            minimum_staff: 3

        };

    }


    function getSchedule(userId, date) {

        return state.schedules.find(

            item =>
                item.user_id === userId &&
                item.work_date === date

        ) || null;

    }


    function getStatus(userId, date) {

        return getSchedule(
            userId,
            date
        )?.status || "none";

    }


    function canEdit(userId, date) {

        if (isOwner()) {

            return true;

        }

        if (userId !== state.user.id) {

            return false;

        }

        const settings = getDaySettings(date);

        return (

            date >= getToday() &&

            settings.is_open &&

            !settings.is_locked

        );

    }


    function getStaffCount(date) {

        const activeUsers = new Set(

            state.roster.map(
                person => person.user_id
            )

        );

        return state.schedules.filter(

            item =>

                item.work_date === date &&

                item.status === "work" &&

                activeUsers.has(item.user_id)

        ).length;

    }


    // ==================================================
    // 系統提示
    // ==================================================

    function showMessage(message, type = "success") {

        const element = $("system-message");

        clearTimeout(messageTimer);

        element.className = type;

        element.textContent = message;

        element.hidden = false;

        messageTimer = setTimeout(() => {

            element.hidden = true;

        }, 7000);

    }


    function showError(error) {

        console.error(
            "白鴉之憩排班系統：",
            error
        );

        showMessage(

            error?.message ||
            "操作失敗，請稍後再試。",

            "error"

        );

    }


    // ==================================================
    // 登入與權限驗證
    // ==================================================

    async function verifySession() {

        if (!db) {

            throw new Error(
                "找不到 Supabase 資料庫設定。"
            );

        }

        const { data, error } =
            await db.auth.getUser();

        if (error || !data.user) {

            window.location.replace(
                "./login.html"
            );

            return false;

        }

        state.user = data.user;

        state.account = await query(

            db.from("staff_accounts")

                .select("*")

                .eq(
                    "user_id",
                    state.user.id
                )

                .maybeSingle()

        );

        if (

            !state.account ||

            !state.account.is_active ||

            ![
                "owner",
                "manager",
                "staff"
            ].includes(state.account.role)

        ) {

            await db.auth.signOut();

            window.location.replace(
                "./login.html"
            );

            return false;

        }

        if (state.account.staff_id) {

            state.profile = await query(

                db.from("staff_members")

                    .select("*")

                    .eq(
                        "id",
                        state.account.staff_id
                    )

                    .maybeSingle()

            );

        }

        $("staff-name").textContent =

            state.profile?.name ||

            "駐館員工";

        $("staff-role").textContent =

            ROLES[state.account.role] ||

            "員工";

        $("owner-settings-tab").hidden =
            !isOwner();

        return true;

    }


    // ==================================================
    // 讀取排班資料
    // ==================================================

    async function loadMonth() {

        const version = ++loadVersion;

        const { start, end } = monthRange();

        state.loading = true;

        try {

            const [
                roster,
                schedules,
                days
            ] = await Promise.all([

                query(

                    db.rpc(
                        "raven_schedule_roster"
                    )

                ),

                query(

                    db.from(
                        "raven_staff_schedules"
                    )

                        .select(

                            "id,user_id,work_date,status,updated_at"

                        )

                        .gte(
                            "work_date",
                            start
                        )

                        .lte(
                            "work_date",
                            end
                        )

                ),

                query(

                    db.from(
                        "raven_schedule_days"
                    )

                        .select("*")

                        .gte(
                            "work_date",
                            start
                        )

                        .lte(
                            "work_date",
                            end
                        )

                )

            ]);

            if (version !== loadVersion) {

                return;

            }

            state.roster = roster || [];

            state.schedules = schedules || [];

            state.days = Object.fromEntries(

                (days || []).map(

                    item => [

                        item.work_date,

                        item

                    ]

                )

            );

            renderAll();

        } finally {

            if (version === loadVersion) {

                state.loading = false;

            }

        }

    }


    // ==================================================
    // 月份及分頁控制
    // ==================================================

    function renderMonthTitle() {

        $("month-title").textContent =

            state.year + " 年 " +

            state.month + " 月";

    }


    async function changeMonth(amount) {

        if (state.saving) return;

        const date = new Date(

            Date.UTC(

                state.year,

                state.month - 1 + amount,

                1

            )

        );

        state.year =
            date.getUTCFullYear();

        state.month =
            date.getUTCMonth() + 1;

        renderMonthTitle();

        await loadMonth();

        updateDefaultDates();

    }


    async function returnToToday() {

        if (state.saving) return;

        const [year, month] =

            getToday()

                .split("-")

                .map(Number);

        state.year = year;

        state.month = month;

        renderMonthTitle();

        await loadMonth();

        updateDefaultDates();

    }


    function switchTab(tab) {

        if (

            tab === "settings" &&

            !isOwner()

        ) {

            return;

        }

        state.tab = tab;

        document.querySelectorAll(

            ".tab-button"

        ).forEach(button => {

            button.classList.toggle(

                "active",

                button.dataset.tab === tab

            );

        });

        document.querySelectorAll(

            ".tab-panel"

        ).forEach(panel => {

            panel.hidden =

                panel.id !== "panel-" + tab;

        });

    }


    function updateDefaultDates() {

        const { start } = monthRange();

        const today = getToday();

        const defaultDate =

            today.startsWith(

                state.year + "-" +

                pad(state.month)

            )

                ? today

                : start;

        $("bulk-start").value =
            defaultDate;

        $("bulk-end").value =
            defaultDate;

        $("bulk-start").min = today;

        $("bulk-end").min = today;

        $("settings-date").value =
            defaultDate;

        fillDaySettings(defaultDate);

    }


    // ==================================================
    // 個人排班統計
    // ==================================================

    function renderStats() {

        const stats = {

            work: 0,

            leave: 0,

            maybe: 0,

            none: 0

        };

        monthDates().forEach(date => {

            const settings =

                getDaySettings(date);

            if (!settings.is_open) {

                return;

            }

            const status = getStatus(

                state.user.id,

                date

            );

            stats[status]++;

        });

        $("stat-work").textContent =
            stats.work;

        $("stat-leave").textContent =
            stats.leave;

        $("stat-maybe").textContent =
            stats.maybe;

        $("stat-empty").textContent =
            stats.none;

    }


    // ==================================================
    // 個人排班月曆
    // ==================================================

    function renderCalendar() {

        const today = getToday();

        const dates = monthDates();

        const firstWeekday = weekday(
            dates[0]
        );

        let html = "";

        for (

            let index = 0;

            index < firstWeekday;

            index++

        ) {

            html += `

                <div class="calendar-day empty"

                     aria-hidden="true">

                </div>

            `;

        }

        dates.forEach(date => {

            const settings =

                getDaySettings(date);

            const status = getStatus(

                state.user.id,

                date

            );

            const info = STATUS[status];

            const editable = canEdit(

                state.user.id,

                date

            );

            const classes = [

                "calendar-day",

                settings.is_open

                    ? info.className

                    : "closed",

                date === today

                    ? "today"

                    : "",

                date < today

                    ? "past"

                    : "",

                settings.is_locked

                    ? "locked"

                    : ""

            ].filter(Boolean).join(" ");

            html += `

                <button

                    type="button"

                    class="${classes}"

                    data-calendar-date="${E(date)}"

                    ${editable ? "" : "disabled"}

                    title="${E(formatDate(date))}"

                >

                    <span class="day-number">

                        ${Number(date.slice(-2))}

                    </span>

                    ${

                        settings.is_locked

                            ? `

                                <i class="fa-solid

                                    fa-lock day-lock"></i>

                            `

                            : ""

                    }

                    <span class="day-status">

                        ${

                            settings.is_open

                                ? info.label

                                : "不營業"

                        }

                    </span>

                    ${

                        date === today

                            ? `

                                <span class="today-label">

                                    今日

                                </span>

                            `

                            : ""

                    }

                </button>

            `;

        });

        $("calendar-grid").innerHTML = html;

    }


    // ==================================================
    // 全員排班總覽
    // ==================================================

    function renderOverview() {

        const dates = monthDates();

        const today = getToday();

        let head = `

            <tr>

                <th>駐館人員</th>

        `;

        dates.forEach(date => {

            const settings =
                getDaySettings(date);

            const classes = [

                date === today
                    ? "today"
                    : "",

                [0, 6].includes(
                    weekday(date)
                )
                    ? "weekend"
                    : "",

                !settings.is_open
                    ? "closed"
                    : ""

            ].join(" ");

            head += `

                <th class="${classes}">

                    ${Number(date.slice(-2))}

                    <br>

                    <small>

                        ${weekdayLabel(date)}

                        ${

                            settings.is_locked

                                ? " 🔒"

                                : ""

                        }

                    </small>

                </th>

            `;

        });

        head += `

                <th>上班</th>

                <th>請假</th>

            </tr>

        `;

        $("overview-head").innerHTML = head;

        let body = "";

        state.roster.forEach(person => {

            let workCount = 0;

            let leaveCount = 0;

            body += `

                <tr>

                    <td class="staff-name-cell">

                        ${E(person.staff_name)}

                        <small>

                            ${

                                E(

                                    ROLES[

                                        person.staff_role

                                    ] || "員工"

                                )

                            }

                        </small>

                    </td>

            `;

            dates.forEach(date => {

                const settings =
                    getDaySettings(date);

                const status = getStatus(

                    person.user_id,

                    date

                );

                const info = STATUS[status];

                if (settings.is_open) {

                    if (status === "work") {

                        workCount++;

                    }

                    if (status === "leave") {

                        leaveCount++;

                    }

                }

                const editable = canEdit(

                    person.user_id,

                    date

                );

                if (!settings.is_open && !isOwner()) {

                    body += `

                        <td class="closed">

                            休

                        </td>

                    `;

                    return;

                }

                body += `

                    <td class="${

                        settings.is_open

                            ? ""

                            : "closed"

                    }">

                        <button

                            type="button"

                            class="schedule-badge

                                   ${info.className}"

                            data-overview-user="${

                                E(person.user_id)

                            }"

                            data-overview-date="${

                                E(date)

                            }"

                            ${editable ? "" : "disabled"}

                            title="${

                                E(

                                    person.staff_name +

                                    "・" +

                                    info.label

                                )

                            }"

                        >

                            ${info.short}

                        </button>

                    </td>

                `;

            });

            body += `

                    <td class="count-good">

                        ${workCount}

                    </td>

                    <td>

                        ${leaveCount}

                    </td>

                </tr>

            `;

        });

        $("overview-body").innerHTML = body;

        let foot = `

            <tr>

                <th>預定出勤人數</th>

        `;

        dates.forEach(date => {

            const settings =
                getDaySettings(date);

            const count =
                getStaffCount(date);

            if (!settings.is_open) {

                foot += `

                    <td class="closed">—</td>

                `;

                return;

            }

            const className =

                count < settings.minimum_staff

                    ? "count-low"

                    : "count-good";

            foot += `

                <td class="${className}"

                    title="最低需求：

                           ${settings.minimum_staff} 人">

                    ${count}

                </td>

            `;

        });

        foot += `

                <td colspan="2"></td>

            </tr>

        `;

        $("overview-foot").innerHTML = foot;

    }


    // ==================================================
    // 人力不足提醒
    // ==================================================

    function renderAlerts() {

        const today = getToday();

        const alerts = monthDates()

            .filter(date => {

                const settings =

                    getDaySettings(date);

                return (

                    date >= today &&

                    settings.is_open &&

                    getStaffCount(date) <

                    settings.minimum_staff

                );

            });

        if (!alerts.length) {

            $("staff-alerts").innerHTML = `

                <div class="alert-success">

                    <i class="fa-solid

                              fa-circle-check"></i>

                    目前剩餘營業日均已達到

                    最低出勤人數。

                </div>

            `;

            return;

        }

        $("staff-alerts").innerHTML =

            alerts.map(date => {

                const settings =

                    getDaySettings(date);

                const count =

                    getStaffCount(date);

                const shortage =

                    settings.minimum_staff -

                    count;

                return `

                    <div class="alert-item">

                        <strong>

                            <i class="fa-solid

                                fa-triangle-exclamation"></i>

                            ${E(formatDate(date))}

                        </strong>

                        <span>

                            已登記 ${count} 人

                            ／最低需求

                            ${settings.minimum_staff} 人

                            ／尚缺 ${shortage} 人

                        </span>

                    </div>

                `;

            }).join("");

    }


    // ==================================================
    // 開啟排班編輯視窗
    // ==================================================

    async function openScheduleDialog(

        userId,

        date

    ) {

        if (

            state.loading ||

            state.saving ||

            !canEdit(userId, date)

        ) {

            return;

        }

        const selected = {

            userId,

            date

        };

        state.selected = selected;

        const person = state.roster.find(

            item => item.user_id === userId

        );

        const schedule =

            getSchedule(userId, date);

        $("dialog-staff-name").textContent =

            person?.staff_name ||

            state.profile?.name ||

            "駐館員工";

        $("dialog-date").textContent =

            formatDate(date);

        const currentStatus =

            schedule?.status || "none";

        document.querySelectorAll(

            'input[name="schedule-status"]'

        ).forEach(radio => {

            radio.checked =

                radio.value === currentStatus;

        });

        $("schedule-note").value = "";

        if (schedule) {

            const note = await query(

                db.from(
                    "raven_schedule_notes"
                )

                    .select("note")

                    .eq(

                        "schedule_id",

                        schedule.id

                    )

                    .maybeSingle()

            );

            if (state.selected !== selected) {

                return;

            }

            $("schedule-note").value =

                note?.note || "";

        }

        if (

            state.selected === selected &&

            !$("schedule-dialog").open

        ) {

            $("schedule-dialog").showModal();

        }

    }


    // ==================================================
    // 儲存單日排班
    // ==================================================

    async function saveSchedule(event) {

        event.preventDefault();

        if (

            state.saving ||

            !state.selected

        ) {

            return;

        }

        const {

            userId,

            date

        } = state.selected;

        const status = document.querySelector(

            'input[name="schedule-status"]:checked'

        )?.value;

        const note =

            $("schedule-note").value.trim();

        if (!STATUS[status]) {

            showMessage(

                "請先選擇出勤狀態。",

                "warning"

            );

            return;

        }

        if (!canEdit(userId, date)) {

            showMessage(

                "此日期目前不允許修改。",

                "error"

            );

            return;

        }

        state.saving = true;

        $("dialog-save").disabled = true;

        let scheduleSaved = false;

        try {

            if (status === "none") {

                await query(

                    db.from(
                        "raven_staff_schedules"
                    )

                        .delete()

                        .eq("user_id", userId)

                        .eq("work_date", date)

                );

                scheduleSaved = true;

            } else {

                const schedule = await query(

                    db.from(
                        "raven_staff_schedules"
                    )

                        .upsert(

                            {

                                user_id: userId,

                                work_date: date,

                                status

                            },

                            {

                                onConflict:

                                    "user_id,work_date"

                            }

                        )

                        .select("id")

                        .single()

                );

                scheduleSaved = true;

                if (note) {

                    await query(

                        db.from(
                            "raven_schedule_notes"
                        )

                            .upsert(

                                {

                                    schedule_id:

                                        schedule.id,

                                    note

                                },

                                {

                                    onConflict:

                                        "schedule_id"

                                }

                            )

                    );

                } else {

                    await query(

                        db.from(
                            "raven_schedule_notes"
                        )

                            .delete()

                            .eq(

                                "schedule_id",

                                schedule.id

                            )

                    );

                }

            }

            await loadMonth();

            $("schedule-dialog").close();

            showMessage(

                formatDate(date) +

                " 的排班已更新為「" +

                STATUS[status].label +

                "」。"

            );

        } catch (error) {

            if (scheduleSaved) {

                await loadMonth().catch(
                    console.error
                );

                showMessage(

                    "排班可能已儲存，但備註或重新整理未完成，請確認後重試。",

                    "warning"

                );

            } else {

                showError(error);

            }

        } finally {

            state.saving = false;

            $("dialog-save").disabled = false;

        }

    }


    // ==================================================
    // 快速批次排班
    // ==================================================

    async function saveBulkSchedule(event) {

        event.preventDefault();

        if (state.saving) return;

        const start = $("bulk-start").value;

        const end = $("bulk-end").value;

        const status = $("bulk-status").value;

        const today = getToday();

        if (

            !start ||

            !end ||

            start > end ||

            !STATUS[status]

        ) {

            showMessage(

                "請確認排班日期及狀態。",

                "warning"

            );

            return;

        }

        if (start < today) {

            showMessage(

                "快速排班不可選擇過去日期。",

                "warning"

            );

            return;

        }

        const dates = [];

        let current = start;

        while (current <= end) {

            dates.push(current);

            current = addDays(current, 1);

            if (dates.length > 366) {

                showMessage(

                    "單次快速排班最多設定 366 日。",

                    "warning"

                );

                return;

            }

        }

        if (

            !window.confirm(

                "確定將指定期間設為「" +

                STATUS[status].label +

                "」？\n\n" +

                "原有排班狀態將被覆蓋。"

            )

        ) {

            return;

        }

        state.saving = true;

        const button =

            event.target.querySelector(

                'button[type="submit"]'

            );

        button.disabled = true;

        try {

            const settings = await query(

                db.from(
                    "raven_schedule_days"
                )

                    .select("*")

                    .gte("work_date", start)

                    .lte("work_date", end)

            );

            const map = new Map(

                (settings || []).map(item => [

                    item.work_date,

                    item

                ])

            );

            const allowed = dates.filter(date => {

                const day = map.get(date);

                return (

                    !day ||

                    (

                        day.is_open &&

                        !day.is_locked

                    )

                );

            });

            if (!allowed.length) {

                showMessage(

                    "指定期間沒有可以設定的日期。",

                    "warning"

                );

                return;

            }

            if (status === "none") {

                await query(

                    db.from(
                        "raven_staff_schedules"
                    )

                        .delete()

                        .eq(

                            "user_id",

                            state.user.id

                        )

                        .in(

                            "work_date",

                            allowed

                        )

                );

            } else {

                const rows = allowed.map(date => ({

                    user_id: state.user.id,

                    work_date: date,

                    status

                }));

                await query(

                    db.from(
                        "raven_staff_schedules"
                    )

                        .upsert(

                            rows,

                            {

                                onConflict:

                                    "user_id,work_date"

                            }

                        )

                );

            }

            await loadMonth();

            showMessage(

                "已完成 " +

                allowed.length +

                " 日的快速排班，略過 " +

                (dates.length - allowed.length) +

                " 日。"

            );

        } catch (error) {

            showError(error);

        } finally {

            state.saving = false;

            button.disabled = false;

        }

    }


    // ==================================================
    // 店長營業日管理
    // ==================================================

    async function fillDaySettings(date) {

        if (!date || !isOwner()) return;

        let settings =
            getDaySettings(date);

        const range = monthRange();

        if (

            date < range.start ||

            date > range.end

        ) {

            settings = await query(

                db.from(
                    "raven_schedule_days"
                )

                    .select("*")

                    .eq("work_date", date)

                    .maybeSingle()

            ) || settings;

        }

        if ($("settings-date").value !== date) {

            return;

        }

        $("settings-open").checked =

            settings.is_open;

        $("settings-locked").checked =

            settings.is_locked;

        $("minimum-staff").value =

            settings.minimum_staff;

    }


    async function saveDaySettings(event) {

        event.preventDefault();

        if (

            !isOwner() ||

            state.saving

        ) {

            return;

        }

        const date =

            $("settings-date").value;

        const minimum = Number(

            $("minimum-staff").value

        );

        if (

            !date ||

            !Number.isInteger(minimum) ||

            minimum < 0 ||

            minimum > 100

        ) {

            showMessage(

                "請確認日期及最低出勤人數。",

                "warning"

            );

            return;

        }

        state.saving = true;

        const button =

            event.target.querySelector(

                'button[type="submit"]'

            );

        button.disabled = true;

        try {

            await query(

                db.from(
                    "raven_schedule_days"
                )

                    .upsert(

                        {

                            work_date: date,

                            is_open:

                                $("settings-open").checked,

                            is_locked:

                                $("settings-locked").checked,

                            minimum_staff: minimum

                        },

                        {

                            onConflict: "work_date"

                        }

                    )

            );

            await loadMonth();

            showMessage(

                formatDate(date) +

                " 的營業日設定已更新。"

            );

        } catch (error) {

            showError(error);

        } finally {

            state.saving = false;

            button.disabled = false;

        }

    }


    function renderDaySettings() {

        if (!isOwner()) return;

        $("day-settings-list").innerHTML =

            monthDates().map(date => {

                const settings =

                    getDaySettings(date);

                return `

                    <div class="settings-item">

                        <div>

                            <strong>

                                ${E(formatDate(date))}

                            </strong>

                            <br>

                            <small>

                                最低出勤需求：

                                ${settings.minimum_staff} 人

                            </small>

                        </div>

                        <div class="calendar-legend"

                             style="margin:0">

                            <span class="legend ${

                                settings.is_open

                                    ? "work"

                                    : "closed"

                            }">

                                ${

                                    settings.is_open

                                        ? "正常營業"

                                        : "不營業"

                                }

                            </span>

                            ${

                                settings.is_locked

                                    ? `

                                        <span class="legend locked">

                                            已鎖定

                                        </span>

                                    `

                                    : ""

                            }

                        </div>

                        <button

                            type="button"

                            class="secondary-button"

                            data-setting-date="${E(date)}"

                        >

                            <i class="fa-solid fa-pen"></i>

                            編輯

                        </button>

                    </div>

                `;

            }).join("");

    }


    // ==================================================
    // 更新畫面
    // ==================================================

    function renderAll() {

        renderMonthTitle();

        renderStats();

        renderCalendar();

        renderOverview();

        renderAlerts();

        renderDaySettings();

    }


    // ==================================================
    // 即時同步
    // ==================================================

    function startRealtime() {

        if (state.channel) return;

        const refresh = () => {

            clearTimeout(refreshTimer);

            refreshTimer = setTimeout(() => {

                if (state.saving) {

                    refresh();

                    return;

                }

                loadMonth().catch(showError);

            }, 700);

        };

        state.channel = db.channel(

            "white-raven-schedules"

        )

        .on(

            "postgres_changes",

            {

                event: "*",

                schema: "public",

                table: "raven_staff_schedules"

            },

            refresh

        )

        .on(

            "postgres_changes",

            {

                event: "*",

                schema: "public",

                table: "raven_schedule_days"

            },

            refresh

        )

        .subscribe(status => {

            if (

                status === "CHANNEL_ERROR" ||

                status === "TIMED_OUT"

            ) {

                console.warn(

                    "排班即時同步暫時中斷。",

                    status

                );

            }

        });

    }


    // ==================================================
    // 綁定操作事件
    // ==================================================

    function bindEvents() {

        document.querySelectorAll(

            ".tab-button"

        ).forEach(button => {

            button.addEventListener(

                "click",

                () => switchTab(

                    button.dataset.tab

                )

            );

        });


        $("prev-month").addEventListener(

            "click",

            () => changeMonth(-1).catch(showError)

        );


        $("next-month").addEventListener(

            "click",

            () => changeMonth(1).catch(showError)

        );


        $("today-btn").addEventListener(

            "click",

            () => returnToToday().catch(showError)

        );


        $("refresh-btn").addEventListener(

            "click",

            async () => {

                if (state.saving) return;

                try {

                    await loadMonth();

                    showMessage(
                        "排班資料已更新。"
                    );

                } catch (error) {

                    showError(error);

                }

            }

        );


        $("calendar-grid").addEventListener(

            "click",

            event => {

                const button = event.target.closest(

                    "[data-calendar-date]"

                );

                if (!button || button.disabled) {

                    return;

                }

                openScheduleDialog(

                    state.user.id,

                    button.dataset.calendarDate

                ).catch(showError);

            }

        );


        $("overview-body").addEventListener(

            "click",

            event => {

                const button = event.target.closest(

                    "[data-overview-date]"

                );

                if (!button || button.disabled) {

                    return;

                }

                openScheduleDialog(

                    button.dataset.overviewUser,

                    button.dataset.overviewDate

                ).catch(showError);

            }

        );


        $("schedule-form").addEventListener(

            "submit",

            saveSchedule

        );


        $("dialog-cancel").addEventListener(

            "click",

            () => {

                if (!state.saving) {

                    $("schedule-dialog").close();

                }

            }

        );


        $("schedule-dialog").addEventListener(

            "cancel",

            event => {

                if (state.saving) {

                    event.preventDefault();

                }

            }

        );


        $("schedule-dialog").addEventListener(

            "close",

            () => {

                state.selected = null;

                $("schedule-note").value = "";

            }

        );


        $("bulk-form").addEventListener(

            "submit",

            saveBulkSchedule

        );


        $("settings-date").addEventListener(

            "change",

            event => {

                fillDaySettings(

                    event.target.value

                ).catch(showError);

            }

        );


        $("day-settings-form").addEventListener(

            "submit",

            saveDaySettings

        );


        $("day-settings-list").addEventListener(

            "click",

            event => {

                const button = event.target.closest(

                    "[data-setting-date]"

                );

                if (!button || !isOwner()) {

                    return;

                }

                const date =

                    button.dataset.settingDate;

                $("settings-date").value = date;

                fillDaySettings(date).catch(showError);

                $("day-settings-form").scrollIntoView({

                    behavior: "smooth",

                    block: "center"

                });

            }

        );


        $("logout-btn").addEventListener(

            "click",

            async () => {

                if (state.saving) return;

                try {

                    const { error } =

                        await db.auth.signOut();

                    if (error) throw error;

                    window.location.replace(

                        "./login.html"

                    );

                } catch (error) {

                    showError(error);

                }

            }

        );


        document.addEventListener(

            "visibilitychange",

            () => {

                if (

                    !document.hidden &&

                    !state.saving

                ) {

                    loadMonth().catch(showError);

                }

            }

        );


        window.addEventListener(

            "pagehide",

            () => {

                if (state.channel) {

                    db.removeChannel(

                        state.channel

                    );

                    state.channel = null;

                }

            }

        );


        window.addEventListener(

            "pageshow",

            event => {

                if (event.persisted) {

                    startRealtime();

                    loadMonth().catch(showError);

                }

            }

        );

    }


    // ==================================================
    // 系統初始化
    // ==================================================

    async function initialize() {

        try {

            const authorized =

                await verifySession();

            if (!authorized) return;

            const [year, month] =

                getToday()

                    .split("-")

                    .map(Number);

            state.year = year;

            state.month = month;

            bindEvents();

            await loadMonth();

            updateDefaultDates();

            switchTab("personal");

            $("loading-screen").hidden = true;

            $("attendance-app").hidden = false;

            startRealtime();

        } catch (error) {

            console.error(

                "排班系統初始化失敗：",

                error

            );

            const loading = $("loading-screen");

            loading.innerHTML = `

                <i class="fa-solid

                          fa-triangle-exclamation"></i>

                <h2>無法載入出勤名冊</h2>

                <p>

                    ${

                        E(

                            error?.message ||

                            "資料庫連線失敗"

                        )

                    }

                </p>

                <button

                    class="primary-button"

                    type="button"

                    id="retry-load"

                >

                    重新載入

                </button>

                <a href="./admin.html"

                   class="return-button">

                    返回館務管理室

                </a>

            `;

            $("retry-load").addEventListener(

                "click",

                () => window.location.reload()

            );

        }

    }

    initialize();

})();
