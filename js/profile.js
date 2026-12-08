// ==================================================
// 白鴉之憩 THE WHITE RAVEN'S REST
// 員工個人駐館卷宗 V1.1
// ==================================================

(function () {

    "use strict";

    const db = window.ravenDB;

    const $ = id => document.getElementById(id);

    const STORAGE_BUCKET = "raven-images";

    const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

    const IMAGE_TYPES = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp"
    };

    const STATUS = {

        available: {
            label: "服務中",
            className: "available"
        },

        busy: {
            label: "忙碌中",
            className: "busy"
        },

        off_duty: {
            label: "未上班",
            className: "off_duty"
        }

    };

    const ROLES = {

        owner: "店長",

        manager: "管理員",

        staff: "員工"

    };

    const state = {

        user: null,

        profile: null,

        selectedFile: null,

        localImageURL: null,

        saving: false,

        dirty: false,

        refreshing: false

    };

    let messageTimer = null;

    let refreshTimer = null;


    // ==================================================
    // 01. 基礎工具
    // ==================================================

    async function request(operation) {

        const { data, error } = await operation;

        if (error) {

            throw error;

        }

        return data;

    }


    function safeURL(value) {

        if (!value) return "";

        try {

            const url = new URL(
                String(value).trim()
            );

            return url.protocol === "https:"
                ? url.href
                : "";

        } catch {

            return "";

        }

    }


    function textLength(value) {

        return Array.from(
            String(value || "")
        ).length;

    }


    function getCurrentImage() {

        if (
            state.selectedFile &&
            state.localImageURL
        ) {

            return state.localImageURL;

        }

        return safeURL(
            $("image-url").value
        );

    }


    function releaseLocalImage() {

        if (state.localImageURL) {

            URL.revokeObjectURL(
                state.localImageURL
            );

        }

        state.localImageURL = null;

        state.selectedFile = null;

        $("image-file").value = "";

    }


    function setDirty(value = true) {

        state.dirty = value;

        document.title = value

            ? "＊個人駐館卷宗 | 白鴉之憩"

            : "個人駐館卷宗 | 白鴉之憩";

    }


    // ==================================================
    // 02. 系統通知
    // ==================================================

    function showMessage(
        message,
        type = "success",
        duration = 6500
    ) {

        const element = $("system-message");

        clearTimeout(messageTimer);

        element.className = type;

        element.textContent = message;

        element.hidden = false;

        if (duration > 0) {

            messageTimer = setTimeout(() => {

                element.hidden = true;

            }, duration);

        }

    }


    function hideMessage() {

        clearTimeout(messageTimer);

        $("system-message").hidden = true;

    }


    function showError(error) {

        console.error(
            "白鴉之憩個人資料系統：",
            error
        );

        showMessage(

            error?.message ||

            "操作失敗，請稍後再試。",

            "error",

            10000

        );

    }


    // ==================================================
    // 03. 照片顯示工具
    // ==================================================

    function displayImage(
        imageId,
        placeholderId,
        url
    ) {

        const image = $(imageId);

        const placeholder = $(placeholderId);

        image.onload = null;

        image.onerror = null;

        if (!url) {

            image.hidden = true;

            image.removeAttribute("src");

            placeholder.hidden = false;

            return;

        }

        image.onload = () => {

            image.hidden = false;

            placeholder.hidden = true;

        };

        image.onerror = () => {

            image.hidden = true;

            placeholder.hidden = false;

        };

        image.referrerPolicy = "no-referrer";

        image.hidden = true;

        placeholder.hidden = false;

        image.src = url;

        if (
            image.complete &&
            image.naturalWidth > 0
        ) {

            image.hidden = false;

            placeholder.hidden = true;

        }

    }


    // ==================================================
    // 04. 登入驗證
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

        state.profile = await request(

            db.rpc(
                "raven_get_my_profile"
            )

        );

        if (!state.profile) {

            throw new Error(

                "找不到您的員工資料。"

            );

        }

        if (
            !Object.hasOwn(
                ROLES,
                state.profile.role
            )
        ) {

            throw new Error(

                "此帳號沒有員工操作權限。"

            );

        }

        return true;

    }


    // ==================================================
    // 05. 服務狀態顯示
    // ==================================================

    function renderServiceStatus(status) {

        const currentStatus =

            Object.hasOwn(STATUS, status)

                ? status

                : "off_duty";

        const info = STATUS[currentStatus];

        $("identity-status-dot").className =

            "status-dot " + info.className;

        $("identity-status-text").textContent =

            info.label;

        $("preview-status-dot").className =

            "status-dot " + info.className;

        $("preview-status-text").textContent =

            info.label;

        $("preview-service").className =

            "preview-service " + info.className;

    }


    // ==================================================
    // 06. 顯示員工身分
    // ==================================================

    function renderIdentity() {

        const profile = state.profile;

        if (!profile) return;

        const name =

            profile.name || "駐館員工";

        const title =

            profile.title || "員工";

        $("identity-name").textContent = name;

        $("identity-title").textContent = title;

        $("identity-role").textContent =

            ROLES[profile.role] || "員工";

        $("profile-name").value = name;

        $("profile-title").value = title;

        $("preview-name").textContent = name;

        $("preview-en-name").textContent =

            profile.en_name || "";

        $("preview-role").textContent = title;

        displayImage(

            "identity-image",

            "identity-placeholder",

            safeURL(profile.image_url)

        );

        renderServiceStatus(
            profile.service_status
        );

    }


    // ==================================================
    // 07. 字數統計
    // ==================================================

    function updateCounters() {

        const biography =

            $("profile-biography").value;

        const quote =

            $("profile-quote").value;

        $("biography-counter").textContent =

            textLength(biography) + " / 1500";

        $("quote-counter").textContent =

            textLength(quote) + " / 300";

    }


    // ==================================================
    // 08. 即時預覽
    // ==================================================

    function updateTextPreview() {

        const biography =

            $("profile-biography").value.trim();

        const quote =

            $("profile-quote").value.trim();

        $("preview-biography").textContent =

            biography ||

            "尚未設定個人介紹。";

        const quoteElement = $("preview-quote");

        quoteElement.textContent =

            quote ? "「" + quote + "」" : "";

        quoteElement.hidden = !quote;

        updateCounters();

    }


    function updatePhotoPreview() {

        const imageURL = getCurrentImage();

        displayImage(

            "photo-preview",

            "photo-placeholder",

            imageURL

        );

        displayImage(

            "preview-image",

            "preview-placeholder",

            imageURL

        );

    }


    function renderPreview() {

        updateTextPreview();

        updatePhotoPreview();

    }


    // ==================================================
    // 09. 載入已儲存的個人資料
    // ==================================================

    function fillProfileForm() {

        if (!state.profile) return;

        releaseLocalImage();

        $("profile-biography").value =

            state.profile.biography || "";

        $("profile-quote").value =

            state.profile.quote || "";

        $("image-url").value =

            state.profile.image_url || "";

        renderIdentity();

        renderPreview();

        setDirty(false);

    }


    // ==================================================
    // 10. 驗證角色照片
    // ==================================================

    async function validateImage(file) {

        if (!file) {

            throw new Error(

                "請先選擇角色照片。"

            );

        }

        if (
            !Object.hasOwn(
                IMAGE_TYPES,
                file.type
            )
        ) {

            throw new Error(

                "照片僅支援 JPG、PNG、WEBP 格式。"

            );

        }

        if (file.size > MAX_IMAGE_SIZE) {

            throw new Error(

                "單張照片不得超過 5 MB。"

            );

        }

        const temporaryURL =

            URL.createObjectURL(file);

        try {

            await new Promise(

                (resolve, reject) => {

                    const image = new Image();

                    image.onload = resolve;

                    image.onerror = () => reject(

                        new Error(
                            "無法讀取此圖片檔案。"
                        )

                    );

                    image.src = temporaryURL;

                }

            );

        } finally {

            URL.revokeObjectURL(
                temporaryURL
            );

        }

    }


    // ==================================================
    // 11. 選擇角色照片
    // ==================================================

    async function handleImageSelect(event) {

        if (state.saving) return;

        const file = event.target.files?.[0];

        if (!file) return;

        try {

            await validateImage(file);

            releaseLocalImage();

            state.selectedFile = file;

            state.localImageURL =

                URL.createObjectURL(file);

            $("image-url").value = "";

            updatePhotoPreview();

            setDirty(true);

            showMessage(

                "角色照片已選取，按下儲存後將正式上傳。",

                "info"

            );

        } catch (error) {

            event.target.value = "";

            showError(error);

        }

    }


    // ==================================================
    // 12. 移除角色照片
    // ==================================================

    function removeImage() {

        if (state.saving) return;

        releaseLocalImage();

        $("image-url").value = "";

        updatePhotoPreview();

        setDirty(true);

        showMessage(

            "照片已從編輯內容移除，儲存後將更新前臺名冊。",

            "info"

        );

    }


    // ==================================================
    // 13. 使用外部圖片網址
    // ==================================================

    function handleImageURL() {

        if (state.saving) return;

        releaseLocalImage();

        updatePhotoPreview();

        setDirty(true);

    }


    // ==================================================
    // 14. 上傳角色照片至 Supabase
    // ==================================================

    async function uploadImage(file) {

        await validateImage(file);

        const extension =

            IMAGE_TYPES[file.type];

        const filename =

            crypto.randomUUID() +

            "." +

            extension;

        // 每位員工使用自己的獨立資料夾。
        // 對應後續設定的 Storage RLS 權限。

        const path =

            "staff-profile/" +

            state.user.id +

            "/" +

            filename;

        const { error } = await db.storage

            .from(STORAGE_BUCKET)

            .upload(

                path,

                file,

                {

                    contentType: file.type,

                    cacheControl: "3600",

                    upsert: false

                }

            );

        if (error) {

            throw error;

        }

        const { data } = db.storage

            .from(STORAGE_BUCKET)

            .getPublicUrl(path);

        if (!safeURL(data?.publicUrl)) {

            throw new Error(

                "照片已上傳，但無法取得圖片網址。"

            );

        }

        return {

            path,

            url: data.publicUrl

        };

    }


    // ==================================================
    // 15. 儲存時鎖定表單
    // ==================================================

    function setSaving(value) {

        state.saving = value;

        [

            "save-profile",

            "reset-profile",

            "remove-image",

            "image-file",

            "image-url",

            "profile-biography",

            "profile-quote",

            "logout-btn"

        ].forEach(id => {

            const element = $(id);

            if (element) {

                element.disabled = value;

            }

        });

        const button = $("save-profile");

        button.innerHTML = value

            ? `

                <i class="fa-solid

                          fa-spinner fa-spin"></i>

                正在儲存...

            `

            : `

                <i class="fa-solid

                          fa-floppy-disk"></i>

                儲存個人資料

            `;

    }


    // ==================================================
    // 16. 儲存個人資料
    // ==================================================

    async function saveProfile(event) {

        event.preventDefault();

        if (state.saving) return;

        const biography =

            $("profile-biography").value.trim();

        const quote =

            $("profile-quote").value.trim();

        const enteredURL =

            $("image-url").value.trim();

        if (textLength(biography) > 1500) {

            showMessage(

                "人物介紹不得超過 1500 字。",

                "warning"

            );

            return;

        }

        if (textLength(quote) > 300) {

            showMessage(

                "代表台詞不得超過 300 字。",

                "warning"

            );

            return;

        }

        let imageURL = safeURL(enteredURL);

        if (
            enteredURL &&
            !imageURL &&
            !state.selectedFile
        ) {

            showMessage(

                "圖片網址必須使用有效的 HTTPS 網址。",

                "warning"

            );

            return;

        }

        if (imageURL.length > 2000) {

            showMessage(

                "圖片網址長度不得超過 2000 字。",

                "warning"

            );

            return;

        }

        let uploadedImage = null;

        let profileSaved = false;

        setSaving(true);

        showMessage(

            "正在儲存個人資料，請稍候...",

            "info",

            0

        );

        try {

            // 有選擇新照片時，先執行圖片上傳。

            if (state.selectedFile) {

                showMessage(

                    "正在上傳角色照片...",

                    "info",

                    0

                );

                uploadedImage = await uploadImage(

                    state.selectedFile

                );

                imageURL = uploadedImage.url;

            }


            // 透過受資料庫保護的 RPC 更新資料。
            // 員工只能修改自己的指定欄位。

            const result = await request(

                db.rpc(

                    "raven_update_my_profile",

                    {

                        p_biography: biography,

                        p_quote: quote,

                        p_image_url: imageURL

                    }

                )

            );

            if (!result || !result.id) {

                throw new Error(

                    "無法確認個人資料已成功儲存。"

                );

            }

            profileSaved = true;

            state.profile = {

                ...state.profile,

                ...result

            };

            fillProfileForm();

            showMessage(

                "個人資料已成功儲存，前臺員工名冊將同步更新。",

                "success",

                10000

            );

            window.scrollTo({

                top: 0,

                behavior: "smooth"

            });

        } catch (error) {

            // 若照片上傳成功，但資料更新未確認，
            // 先保留圖片，避免刪除可能已被名冊引用的照片。

            console.error(

                "個人資料儲存失敗：",

                error,

                {
                    profileSaved,
                    uploadedPath: uploadedImage?.path
                }

            );

            showError(error);

        } finally {

            setSaving(false);

        }

    }


    // ==================================================
    // 17. 還原未儲存的修改
    // ==================================================

    function resetProfile() {

        if (state.saving) return;

        if (

            state.dirty &&

            !window.confirm(

                "確定還原至上一次成功儲存的個人資料？"

            )

        ) {

            return;

        }

        fillProfileForm();

        showMessage(

            "已還原至上一次儲存的個人資料。",

            "success"

        );

    }


    // ==================================================
    // 18. 同步店長協助修改的資料
    // ==================================================

    async function refreshProfile() {

        if (

            state.saving ||

            state.refreshing ||

            !state.profile

        ) {

            return;

        }

        state.refreshing = true;

        try {

            const profile = await request(

                db.rpc(
                    "raven_get_my_profile"
                )

            );

            if (!profile) return;

            if (state.saving) return;

            state.profile = profile;

            // 員工正在編輯資料時，不覆蓋未儲存內容。

            if (state.dirty) {

                renderIdentity();

            } else {

                fillProfileForm();

            }

        } catch (error) {

            console.warn(

                "個人資料同步暫時失敗：",

                error

            );

        } finally {

            state.refreshing = false;

        }

    }


    // ==================================================
    // 19. 登出
    // ==================================================

    async function logout() {

        if (state.saving) return;

        if (

            state.dirty &&

            !window.confirm(

                "目前有尚未儲存的資料，確定登出？"

            )

        ) {

            return;

        }

        try {

            const { error } =

                await db.auth.signOut();

            if (error) throw error;

            setDirty(false);

            releaseLocalImage();

            window.location.replace(

                "./login.html"

            );

        } catch (error) {

            showError(error);

        }

    }


    // ==================================================
    // 20. 綁定操作事件
    // ==================================================

    function bindEvents() {

        $("profile-biography").addEventListener(

            "input",

            () => {

                updateTextPreview();

                setDirty(true);

            }

        );


        $("profile-quote").addEventListener(

            "input",

            () => {

                updateTextPreview();

                setDirty(true);

            }

        );


        $("image-file").addEventListener(

            "change",

            handleImageSelect

        );


        $("image-url").addEventListener(

            "input",

            handleImageURL

        );


        $("remove-image").addEventListener(

            "click",

            removeImage

        );


        $("profile-form").addEventListener(

            "submit",

            saveProfile

        );


        $("reset-profile").addEventListener(

            "click",

            resetProfile

        );


        $("logout-btn").addEventListener(

            "click",

            logout

        );


        // 防止員工離開頁面時遺失未儲存資料。

        window.addEventListener(

            "beforeunload",

            event => {

                if (

                    state.dirty ||

                    state.saving

                ) {

                    event.preventDefault();

                    event.returnValue = "";

                }

            }

        );


        // 重新切回此頁時更新員工身分及服務狀態。

        window.addEventListener(

            "focus",

            refreshProfile

        );


        document.addEventListener(

            "visibilitychange",

            () => {

                if (!document.hidden) {

                    refreshProfile();

                }

            }

        );


        db.auth.onAuthStateChange(

            event => {

                if (event === "SIGNED_OUT") {

                    state.dirty = false;

                    window.location.replace(

                        "./login.html"

                    );

                }

            }

        );

    }


    // ==================================================
    // 21. 初始化系統
    // ==================================================

    async function initialize() {

        try {

            const authorized =

                await verifySession();

            if (!authorized) return;

            fillProfileForm();

            bindEvents();

            $("loading-screen").hidden = true;

            $("profile-app").hidden = false;

            hideMessage();

            // 每 15 秒同步店長可能修改的資料。

            refreshTimer = setInterval(

                () => {

                    if (!document.hidden) {

                        refreshProfile();

                    }

                },

                15000

            );

        } catch (error) {

            console.error(

                "個人資料系統初始化失敗：",

                error

            );

            const loading = $("loading-screen");

            loading.innerHTML = `

                <i class="fa-solid

                          fa-triangle-exclamation"></i>

                <h2>無法開啟個人駐館卷宗</h2>

                <p id="loading-error"></p>

                <button type="button"

                        id="retry-button"

                        class="primary-button">

                    重新載入

                </button>

                <a href="./admin.html"

                   class="secondary-button">

                    返回館務管理室

                </a>

            `;

            $("loading-error").textContent =

                error?.message ||

                "資料庫連線失敗，請稍後再試。";

            $("retry-button").addEventListener(

                "click",

                () => window.location.reload()

            );

        }

    }


    // 啟動個人資料管理系統

    initialize();

})();
