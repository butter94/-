// ==================================================
// 白鴉之憩 THE WHITE RAVEN'S REST
// 個人駐館卷宗 V1.2
// 員工照片構圖調整系統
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
        available: "服務中",
        busy: "忙碌中",
        off_duty: "未上班"
    };

    const ROLES = {
        owner: "店長",
        manager: "管理員",
        staff: "員工"
    };

    const DEFAULT_CROP = {
        x: 50,
        y: 50,
        zoom: 100
    };

    const state = {
        user: null,
        profile: null,

        selectedFile: null,
        localImageURL: null,

        crop: { ...DEFAULT_CROP },

        saving: false,
        dirty: false,
        refreshing: false,

        drag: null,
        imageVersion: 0,
        editVersion: 0
    };

    let messageTimer = null;


    // ==========================================
    // 基礎工具
    // ==========================================

    async function request(operation) {

        const { data, error } = await operation;

        if (error) throw error;

        return data;

    }

    function clamp(value, min, max, fallback) {

        if (value === null || value === undefined) {
            return fallback;
        }

        const number = Number(value);

        if (!Number.isFinite(number)) {
            return fallback;
        }

        return Math.round(
            Math.max(min, Math.min(max, number))
        );

    }

    function safeURL(value) {

        try {

            const url = new URL(
                String(value || "").trim()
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

    function setDirty(value = true) {

        state.dirty = value;
        state.editVersion++;

        document.title = value
            ? "＊個人駐館卷宗 | 白鴉之憩"
            : "個人駐館卷宗 | 白鴉之憩";

    }


    // ==========================================
    // 系統通知
    // ==========================================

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
            error?.message || "操作失敗，請稍後再試。",
            "error",
            10000
        );

    }


    // ==========================================
    // 登入驗證
    // ==========================================

    async function verifySession() {

        if (!db) {

            throw new Error(
                "找不到 Supabase 資料庫設定。"
            );

        }

        const { data, error } =
            await db.auth.getUser();

        if (error || !data.user) {

            window.location.replace("./login.html");

            return false;

        }

        state.user = data.user;

        state.profile = await request(
            db.rpc("raven_get_my_profile")
        );

        if (!state.profile) {

            throw new Error(
                "找不到您的員工資料。"
            );

        }

        if (!Object.hasOwn(ROLES, state.profile.role)) {

            throw new Error(
                "此帳號沒有員工操作權限。"
            );

        }

        return true;

    }


    // ==========================================
    // 照片構圖資料
    // ==========================================

    function readSavedCrop(profile) {

        return {

            x: clamp(
                profile?.image_position_x,
                0, 100, 50
            ),

            y: clamp(
                profile?.image_position_y,
                0, 100, 50
            ),

            zoom: clamp(
                profile?.image_zoom,
                100, 250, 100
            )

        };

    }

    function setCrop(x, y, zoom, dirty = true) {

        state.crop = {

            x: clamp(x, 0, 100, 50),

            y: clamp(y, 0, 100, 50),

            zoom: clamp(zoom, 100, 250, 100)

        };

        syncCropControls();
        applyCropToPreviews();

        if (dirty) {
            setDirty(true);
        }

    }

    function resetCrop(dirty = true) {

        setCrop(50, 50, 100, dirty);

    }

    function syncCropControls() {

        $("image-position-x").value =
            state.crop.x;

        $("image-position-y").value =
            state.crop.y;

        $("image-zoom").value =
            state.crop.zoom;

        $("image-position-x-value").textContent =
            state.crop.x + "%";

        $("image-position-y-value").textContent =
            state.crop.y + "%";

        $("image-zoom-value").textContent =
            state.crop.zoom + "%";

    }


    // ==========================================
    // 照片構圖計算
    // ==========================================

    function getCropGeometry(image, crop) {

        const frame = image.parentElement;

        if (
            !frame ||
            !image.naturalWidth ||
            !image.naturalHeight
        ) {
            return null;
        }

        const frameWidth = frame.clientWidth;
        const frameHeight = frame.clientHeight;

        if (!frameWidth || !frameHeight) {
            return null;
        }

        const scale = Math.max(
            frameWidth / image.naturalWidth,
            frameHeight / image.naturalHeight
        ) * (crop.zoom / 100);

        const width = image.naturalWidth * scale;
        const height = image.naturalHeight * scale;

        return {

            width,

            height,

            overflowX: Math.max(
                0,
                width - frameWidth
            ),

            overflowY: Math.max(
                0,
                height - frameHeight
            )

        };

    }

    function applyImageCrop(image, crop) {

        if (!image || image.hidden) return;

        const geometry =
            getCropGeometry(image, crop);

        if (!geometry) return;

        image.style.position = "absolute";

        image.style.inset = "auto";

        image.style.maxWidth = "none";
        image.style.maxHeight = "none";

        image.style.width =
            geometry.width + "px";

        image.style.height =
            geometry.height + "px";

        image.style.left =

            -(geometry.overflowX * crop.x / 100)

            + "px";

        image.style.top =

            -(geometry.overflowY * crop.y / 100)

            + "px";

        image.style.objectFit = "fill";
        image.style.transform = "none";

    }

    function applyCropToPreviews() {

        applyImageCrop(
            $("photo-preview"),
            state.crop
        );

        applyImageCrop(
            $("preview-image"),
            state.crop
        );

    }

    function applyIdentityCrop() {

        applyImageCrop(
            $("identity-image"),
            readSavedCrop(state.profile)
        );

    }


    // ==========================================
    // 照片來源管理
    // ==========================================

    function getCurrentImage() {

        if (
            state.selectedFile &&
            state.localImageURL
        ) {

            return state.localImageURL;

        }

        return safeURL($("image-url").value);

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


    // ==========================================
    // 照片顯示
    // ==========================================

    function displayImage(
        imageId,
        placeholderId,
        url,
        onReady
    ) {

        const image = $(imageId);

        const placeholder = $(placeholderId);

        const version =
            (Number(image.dataset.loadVersion) || 0) + 1;

        image.dataset.loadVersion = String(version);

        image.onload = null;
        image.onerror = null;

        if (!url) {

            image.hidden = true;

            image.removeAttribute("src");

            placeholder.hidden = false;

            return;

        }

        const ready = () => {

            if (
                Number(image.dataset.loadVersion)
                    !== version
            ) return;

            image.hidden = false;

            placeholder.hidden = true;

            if (onReady) {
                onReady();
            }

        };

        image.onload = ready;

        image.onerror = () => {

            if (
                Number(image.dataset.loadVersion)
                    !== version
            ) return;

            image.hidden = true;

            placeholder.hidden = false;

            if (imageId === "photo-preview") {

                updateCropVisibility(false);

            }

        };

        image.referrerPolicy = "no-referrer";

        image.hidden = true;

        placeholder.hidden = false;

        image.src = url;

        if (
            image.complete &&
            image.naturalWidth > 0
        ) {

            ready();

        }

    }

    function updateCropVisibility(hasImage) {

        $("photo-crop-controls").hidden =
            !hasImage;

        $("crop-drag-hint").hidden =
            !hasImage;

        $("crop-guides").hidden =

            !hasImage ||

            !$("show-crop-guides").checked;

        $("photo-crop-frame").classList.toggle(
            "has-image",
            hasImage
        );

    }

    function updatePhotoPreview() {

        const imageURL = getCurrentImage();

        updateCropVisibility(false);

        displayImage(

            "photo-preview",
            "photo-placeholder",
            imageURL,

            () => {

                updateCropVisibility(true);
                applyCropToPreviews();

            }

        );

        displayImage(

            "preview-image",
            "preview-placeholder",
            imageURL,

            applyCropToPreviews

        );

    }


    // ==========================================
    // 員工服務狀態
    // ==========================================

    function renderServiceStatus(status) {

        const currentStatus =

            Object.hasOwn(STATUS, status)

                ? status

                : "off_duty";

        $("identity-status-dot").className =
            "status-dot " + currentStatus;

        $("identity-status-text").textContent =
            STATUS[currentStatus];

        $("preview-status-dot").className =
            "status-dot " + currentStatus;

        $("preview-status-text").textContent =
            STATUS[currentStatus];

        $("preview-service").className =
            "preview-service " + currentStatus;

    }


    // ==========================================
    // 員工身分顯示
    // ==========================================

    function renderIdentity() {

        const profile = state.profile;

        if (!profile) return;

        const name = profile.name || "駐館員工";
        const title = profile.title || "員工";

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

            safeURL(profile.image_url),

            applyIdentityCrop

        );

        renderServiceStatus(
            profile.service_status
        );

    }


    // ==========================================
    // 人物介紹及台詞預覽
    // ==========================================

    function updateTextPreview() {

        const biography =
            $("profile-biography").value;

        const quote =
            $("profile-quote").value;

        $("biography-counter").textContent =
            textLength(biography) + " / 1500";

        $("quote-counter").textContent =
            textLength(quote) + " / 300";

        $("preview-biography").textContent =

            biography.trim() ||

            "尚未設定個人介紹。";

        const quoteElement = $("preview-quote");

        quoteElement.textContent =

            quote.trim()

                ? "「" + quote.trim() + "」"

                : "";

        quoteElement.hidden =
            !quote.trim();

    }

    function fillProfileForm() {

        if (!state.profile) return;

        releaseLocalImage();

        $("profile-biography").value =
            state.profile.biography || "";

        $("profile-quote").value =
            state.profile.quote || "";

        $("image-url").value =
            state.profile.image_url || "";

        state.crop = readSavedCrop(state.profile);

        syncCropControls();

        renderIdentity();

        updateTextPreview();

        updatePhotoPreview();

        setDirty(false);

    }


    // ==========================================
    // 照片格式驗證
    // ==========================================

    async function validateImage(file) {

        if (!file) {

            throw new Error(
                "請先選擇角色照片。"
            );

        }

        if (!Object.hasOwn(IMAGE_TYPES, file.type)) {

            throw new Error(
                "照片僅支援 JPG、PNG、WEBP 格式。"
            );

        }

        if (file.size > MAX_IMAGE_SIZE) {

            throw new Error(
                "單張照片不得超過 5 MB。"
            );

        }

        const url = URL.createObjectURL(file);

        try {

            await new Promise((resolve, reject) => {

                const image = new Image();

                image.onload = resolve;

                image.onerror = () => reject(
                    new Error("無法讀取此圖片檔案。")
                );

                image.src = url;

            });

        } finally {

            URL.revokeObjectURL(url);

        }

    }


    // ==========================================
    // 選擇新照片
    // ==========================================

    async function handleImageSelect(event) {

        if (state.saving) return;

        const file = event.target.files?.[0];

        if (!file) return;

        const version = ++state.imageVersion;

        try {

            await validateImage(file);

            if (
                version !== state.imageVersion ||
                state.saving
            ) return;

            releaseLocalImage();

            state.selectedFile = file;

            state.localImageURL =
                URL.createObjectURL(file);

            $("image-url").value = "";

            resetCrop(false);

            updatePhotoPreview();

            setDirty(true);

            showMessage(

                "照片已選取，可以使用拉桿調整構圖。",

                "info"

            );

        } catch (error) {

            if (version === state.imageVersion) {

                event.target.value = "";

                showError(error);

            }

        }

    }

    function removeImage() {

        if (state.saving) return;

        state.imageVersion++;

        releaseLocalImage();

        $("image-url").value = "";

        resetCrop(false);

        updatePhotoPreview();

        setDirty(true);

        showMessage(

            "照片已從編輯內容移除，儲存後將更新前臺名冊。",

            "info"

        );

    }

    function handleImageURL() {

        if (state.saving) return;

        state.imageVersion++;

        releaseLocalImage();

        resetCrop(false);

        updatePhotoPreview();

        setDirty(true);

    }


    // ==========================================
    // 拉桿操作
    // ==========================================

    function handleCropSlider() {

        if (state.saving) return;

        setCrop(

            $("image-position-x").value,

            $("image-position-y").value,

            $("image-zoom").value

        );

    }


    // ==========================================
    // 滑鼠及手機觸控拖曳
    // ==========================================

    function startDragging(event) {

        if (
            state.saving ||
            $("photo-preview").hidden ||
            !event.isPrimary ||
            event.button !== 0
        ) return;

        const geometry = getCropGeometry(
            $("photo-preview"),
            state.crop
        );

        if (!geometry) return;

        state.drag = {

            pointerId: event.pointerId,

            startX: event.clientX,

            startY: event.clientY,

            cropX: state.crop.x,

            cropY: state.crop.y,

            overflowX: geometry.overflowX,

            overflowY: geometry.overflowY

        };

        const frame = $("photo-crop-frame");

        frame.classList.add("dragging");

        frame.setPointerCapture(event.pointerId);

        event.preventDefault();

    }

    function moveDragging(event) {

        if (
            !state.drag ||
            state.saving ||
            event.pointerId !== state.drag.pointerId
        ) return;

        const drag = state.drag;

        const deltaX =
            event.clientX - drag.startX;

        const deltaY =
            event.clientY - drag.startY;

        const nextX = drag.overflowX > 0

            ? drag.cropX -
              deltaX / drag.overflowX * 100

            : drag.cropX;

        const nextY = drag.overflowY > 0

            ? drag.cropY -
              deltaY / drag.overflowY * 100

            : drag.cropY;

        setCrop(

            nextX,

            nextY,

            state.crop.zoom

        );

        event.preventDefault();

    }

    function stopDragging(event) {

        if (!state.drag) return;

        if (
            event &&
            event.pointerId !== state.drag.pointerId
        ) return;

        const frame = $("photo-crop-frame");

        const pointerId = state.drag.pointerId;

        state.drag = null;

        frame.classList.remove("dragging");

        if (frame.hasPointerCapture(pointerId)) {

            frame.releasePointerCapture(pointerId);

        }

    }


    // ==========================================
    // 照片上傳
    // ==========================================

    async function uploadImage(file) {

        await validateImage(file);

        const extension = IMAGE_TYPES[file.type];

        const filename =

            crypto.randomUUID() +

            "." +

            extension;

        const path =

            "staff-profile/" +

            state.user.id +

            "/" +

            filename;

        const { error } = await db.storage

            .from(STORAGE_BUCKET)

            .upload(path, file, {

                contentType: file.type,

                cacheControl: "3600",

                upsert: false

            });

        if (error) throw error;

        const { data } = db.storage

            .from(STORAGE_BUCKET)

            .getPublicUrl(path);

        if (!safeURL(data?.publicUrl)) {

            throw new Error(
                "無法取得已上傳的圖片網址。"
            );

        }

        return {

            path,

            url: data.publicUrl

        };

    }


    // ==========================================
    // 儲存時鎖定操作
    // ==========================================

    function setSaving(value) {

        state.saving = value;

        if (value) {

            state.imageVersion++;

            stopDragging();

        }

        [

            "save-profile",

            "reset-profile",

            "remove-image",

            "image-file",

            "image-url",

            "profile-biography",

            "profile-quote",

            "image-position-x",

            "image-position-y",

            "image-zoom",

            "reset-crop",

            "show-crop-guides",

            "logout-btn"

        ].forEach(id => {

            const element = $(id);

            if (element) {

                element.disabled = value;

            }

        });

        $("save-profile").innerHTML = value

            ? `
                <i class="fa-solid fa-spinner fa-spin"></i>
                正在儲存...
            `

            : `
                <i class="fa-solid fa-floppy-disk"></i>
                儲存個人資料
            `;

    }


    // ==========================================
    // 儲存個人資料及照片構圖
    // ==========================================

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
                "請使用有效的 HTTPS 圖片網址。",
                "warning"
            );

            return;

        }

        if (imageURL.length > 2000) {

            showMessage(
                "圖片網址不得超過 2000 字。",
                "warning"
            );

            return;

        }

        const crop = { ...state.crop };

        setSaving(true);

        try {

            showMessage(

                "正在儲存個人資料與照片構圖...",

                "info",

                0

            );

            if (state.selectedFile) {

                showMessage(

                    "正在上傳角色照片...",

                    "info",

                    0

                );

                const uploaded = await uploadImage(
                    state.selectedFile
                );

                imageURL = uploaded.url;

                // 上傳成功後保留網址，
                // 若後續儲存失敗，重試時不用重複上傳。

                releaseLocalImage();

                $("image-url").value = imageURL;

                updatePhotoPreview();

            }

            const result = await request(

                db.rpc(

                    "raven_update_my_profile_v2",

                    {

                        p_biography: biography,

                        p_quote: quote,

                        p_image_url: imageURL,

                        p_image_position_x: crop.x,

                        p_image_position_y: crop.y,

                        p_image_zoom: crop.zoom

                    }

                )

            );

            if (!result?.id) {

                throw new Error(
                    "無法確認資料已成功儲存。"
                );

            }

            state.profile = {

                ...state.profile,

                ...result

            };

            fillProfileForm();

            showMessage(

                "個人資料及照片構圖已成功儲存。",

                "success",

                10000

            );

            window.scrollTo({

                top: 0,

                behavior: "smooth"

            });

        } catch (error) {

            // 不刪除已上傳的原始圖片，
            // 避免誤刪可能已被資料庫引用的照片。

            showError(error);

        } finally {

            setSaving(false);

        }

    }


    // ==========================================
    // 還原未儲存資料
    // ==========================================

    function resetProfile() {

        if (state.saving) return;

        if (

            state.dirty &&

            !window.confirm(

                "確定還原至上一次成功儲存的個人資料及照片構圖？"

            )

        ) return;

        state.imageVersion++;

        fillProfileForm();

        showMessage(

            "已還原至上一次儲存的資料及照片構圖。"

        );

    }


    // ==========================================
    // 同步店長修改的資料
    // ==========================================

    async function refreshProfile() {

        if (

            state.saving ||

            state.refreshing ||

            !state.profile

        ) return;

        state.refreshing = true;

        const version = state.editVersion;

        try {

            const profile = await request(

                db.rpc("raven_get_my_profile")

            );

            if (

                !profile ||

                state.saving ||

                version !== state.editVersion

            ) return;

            state.profile = profile;

            if (state.dirty) {

                // 正在編輯時不覆蓋未儲存內容。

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


    // ==========================================
    // 登出
    // ==========================================

    async function logout() {

        if (state.saving) return;

        if (

            state.dirty &&

            !window.confirm(

                "目前有尚未儲存的資料，確定登出？"

            )

        ) return;

        try {

            const { error } =
                await db.auth.signOut();

            if (error) throw error;

            setDirty(false);

            releaseLocalImage();

            window.location.replace("./login.html");

        } catch (error) {

            showError(error);

        }

    }


    // ==========================================
    // 綁定操作事件
    // ==========================================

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

        [

            "image-position-x",

            "image-position-y",

            "image-zoom"

        ].forEach(id => {

            $(id).addEventListener(

                "input",

                handleCropSlider

            );

        });

        $("reset-crop").addEventListener(

            "click",

            () => {

                if (!state.saving) {

                    resetCrop();

                }

            }

        );

        $("show-crop-guides").addEventListener(

            "change",

            () => {

                updateCropVisibility(
                    !$("photo-preview").hidden
                );

            }

        );


        // 照片拖曳

        const frame = $("photo-crop-frame");

        frame.addEventListener(

            "pointerdown",

            startDragging

        );

        frame.addEventListener(

            "pointermove",

            moveDragging

        );

        frame.addEventListener(

            "pointerup",

            stopDragging

        );

        frame.addEventListener(

            "pointercancel",

            stopDragging

        );

        frame.addEventListener(

            "lostpointercapture",

            stopDragging

        );


        // 表單操作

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


        // 視窗尺寸改變時重新計算照片構圖

        if ("ResizeObserver" in window) {

            const resizeObserver =

                new ResizeObserver(() => {

                    applyCropToPreviews();

                    applyIdentityCrop();

                });

            resizeObserver.observe(

                $("photo-crop-frame")

            );

            resizeObserver.observe(

                $("public-preview-frame")

            );

        }

        window.addEventListener(

            "resize",

            () => {

                applyCropToPreviews();

                applyIdentityCrop();

            }

        );


        // 未儲存資料離開提醒

        window.addEventListener(

            "beforeunload",

            event => {

                if (state.dirty || state.saving) {

                    event.preventDefault();

                    event.returnValue = "";

                }

            }

        );


        // 同步資料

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

        db.auth.onAuthStateChange(event => {

            if (event === "SIGNED_OUT") {

                state.dirty = false;

                window.location.replace(
                    "./login.html"
                );

            }

        });

    }


    // ==========================================
    // 系統初始化
    // ==========================================

    async function initialize() {

        try {

            const authorized =
                await verifySession();

            if (!authorized) return;

            fillProfileForm();

            bindEvents();

            $("loading-screen").hidden = true;

            $("profile-app").hidden = false;

            requestAnimationFrame(() => {

                applyCropToPreviews();

                applyIdentityCrop();

            });

            hideMessage();

            setInterval(() => {

                if (!document.hidden) {

                    refreshProfile();

                }

            }, 15000);

        } catch (error) {

            console.error(

                "個人駐館卷宗初始化失敗：",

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

    initialize();

})();
