// ---------- 初始化 ----------
document.addEventListener('DOMContentLoaded', () => {
  updateThemeIcon();
  initHostChip();
  initNavigation();
  initTypeTabs();
  initForms();
  initDropzones();

  document.getElementById('shareIdInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') loadShare();
  });
});

// ---------- 主题 ----------
function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'light';
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('theme', next);
  updateThemeIcon();
}

function updateThemeIcon() {
  const theme = document.documentElement.getAttribute('data-theme');
  const icon = document.getElementById('themeIcon');
  if (icon) icon.textContent = theme === 'dark' ? '◑' : '◐';
}

// ---------- 顶栏地址 ----------
function initHostChip() {
  const chip = document.getElementById('hostChip');
  if (chip) chip.textContent = location.host;
}

// ---------- 页面导航 ----------
function initNavigation() {
  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchPage(btn.dataset.page));
  });
}

function switchPage(page) {
  document.querySelectorAll('.page').forEach((p) => p.classList.remove('active'));
  document.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));

  document.getElementById(page).classList.add('active');
  document.querySelector(`.seg-btn[data-page="${page}"]`).classList.add('active');

  if (page === 'list') loadSharesList();
}

// ---------- 分享类型切换 ----------
function initTypeTabs() {
  document.querySelectorAll('.type-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.type-tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');

      const type = btn.dataset.type;
      document.querySelectorAll('.share-form').forEach((f) => f.classList.remove('active'));
      document.getElementById(type + 'Form').classList.add('active');
    });
  });
}

// ---------- 表单提交 ----------
function initForms() {
  document.getElementById('textForm').addEventListener('submit', (e) => {
    e.preventDefault();
    submitText();
  });
  document.getElementById('fileForm').addEventListener('submit', (e) => {
    e.preventDefault();
    submitUpload('file', document.getElementById('fileInput'));
  });
  document.getElementById('imageForm').addEventListener('submit', (e) => {
    e.preventDefault();
    submitUpload('image', document.getElementById('imageInput'));
  });
}

function getPublishOptions() {
  return {
    retention: document.getElementById('retentionSelect').value,
    maxDownloads: document.getElementById('limitSelect').value,
  };
}

async function submitText() {
  const content = document.getElementById('textContent').value.trim();
  if (!content) {
    showToast('请先输入要分享的文本');
    return;
  }

  try {
    const res = await fetch('/api/share', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'text', content, ...getPublishOptions() }),
    });
    const data = await res.json();
    if (data.success) {
      showSuccess(data.shareId);
    } else {
      showToast('发布失败：' + data.message);
    }
  } catch (err) {
    showToast('发布失败：' + err.message);
  }
}

async function submitUpload(type, input) {
  const file = input.files[0];
  if (!file) {
    showToast(type === 'image' ? '请先选择图片' : '请先选择文件');
    return;
  }

  const formData = new FormData();
  formData.append('file', file);
  formData.append('type', type);
  formData.append('fileName', file.name);
  const opts = getPublishOptions();
  formData.append('retention', opts.retention);
  formData.append('maxDownloads', opts.maxDownloads);

  try {
    const res = await fetch('/api/share', { method: 'POST', body: formData });
    const data = await res.json();
    if (data.success) {
      showSuccess(data.shareId);
    } else {
      showToast('发布失败：' + data.message);
    }
  } catch (err) {
    showToast('发布失败：' + err.message);
  }
}

// ---------- 上传区 ----------
function initDropzones() {
  bindPicker('fileInput', 'fileDrop', (file) => {
    document.getElementById('fileName').textContent = '已选择文件';
    document.getElementById('selectedFileName').textContent = file.name;
    document.getElementById('selectedFileSize').textContent = formatSize(file.size);
    document.getElementById('fileInfo').hidden = false;
  });

  bindPicker('imageInput', 'imageDrop', handleImagePick);

  initPasteUpload();
}

function handleImagePick(file) {
  if (!file.type.startsWith('image/')) {
    showToast('请选择图片文件');
    return;
  }
  document.getElementById('imageName').textContent = file.name;
  const reader = new FileReader();
  reader.onload = (e) => {
    document.getElementById('previewImg').src = e.target.result;
    document.getElementById('imagePreview').hidden = false;
  };
  reader.readAsDataURL(file);
}

// 图片表单激活时，支持 Ctrl+V 直接粘贴剪贴板中的图片/截图
function initPasteUpload() {
  document.addEventListener('paste', (e) => {
    const onCreatePage = document.getElementById('create').classList.contains('active');
    const imageFormActive = document.getElementById('imageForm').classList.contains('active');
    if (!onCreatePage || !imageFormActive) return;

    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;

    for (const item of items) {
      if (item.type.startsWith('image/')) {
        e.preventDefault();
        const blob = item.getAsFile();
        const ext = (item.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
        const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
        const file = new File([blob], `粘贴图片-${stamp}.${ext}`, { type: item.type });

        const dt = new DataTransfer();
        dt.items.add(file);
        document.getElementById('imageInput').files = dt.files;

        handleImagePick(file);
        showToast('已从剪贴板读取图片');
        return;
      }
    }
  });
}

function bindPicker(inputId, dropId, onPick) {
  const input = document.getElementById(inputId);
  const drop = document.getElementById(dropId);

  input.addEventListener('change', () => {
    if (input.files[0]) onPick(input.files[0]);
  });

  drop.addEventListener('dragover', (e) => {
    e.preventDefault();
    drop.classList.add('dragover');
  });
  drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('dragover');
    if (e.dataTransfer.files.length > 0) {
      input.files = e.dataTransfer.files;
      onPick(e.dataTransfer.files[0]);
    }
  });
}

// ---------- 发布成功 ----------
function showSuccess(shareId) {
  document.getElementById('shareIdDisplay').textContent = shareId;

  const retentionSel = document.getElementById('retentionSelect');
  const limitSel = document.getElementById('limitSelect');
  const parts = [];
  parts.push(retentionSel.value
    ? retentionSel.options[retentionSel.selectedIndex].text + '后自动删除'
    : '不限时长');
  parts.push(limitSel.value
    ? '限 ' + limitSel.options[limitSel.selectedIndex].text + '，用完即删'
    : '不限次数');
  document.getElementById('successPolicy').textContent = parts.join(' · ');

  const panel = document.getElementById('successMessage');
  panel.hidden = false;
  panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function copyShareId() {
  const id = document.getElementById('shareIdDisplay').textContent;
  try {
    await navigator.clipboard.writeText(id);
    showToast('已复制：' + id);
  } catch {
    // 剪贴板 API 在非 https 的内网地址下可能不可用，回退到选中文本
    const range = document.createRange();
    range.selectNodeContents(document.getElementById('shareIdDisplay'));
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    showToast('已选中 ID，请按 Ctrl+C 复制');
  }
}

function resetForm() {
  document.getElementById('textForm').reset();
  document.getElementById('fileForm').reset();
  document.getElementById('imageForm').reset();
  document.getElementById('fileInfo').hidden = true;
  document.getElementById('imagePreview').hidden = true;
  document.getElementById('successMessage').hidden = true;
  document.getElementById('fileName').textContent = '选择文件，或拖拽到这里';
  document.getElementById('imageName').textContent = '选择图片、拖拽到这里，或直接 Ctrl+V 粘贴';
}

// ---------- 查看分享 ----------
async function loadShare() {
  const shareId = document.getElementById('shareIdInput').value.trim().toUpperCase();
  const errorBox = document.getElementById('errorMessage');
  const content = document.getElementById('shareContent');

  if (!shareId) {
    showToast('请输入分享 ID');
    return;
  }

  try {
    const res = await fetch(`/api/share/${shareId}`);
    const data = await res.json();

    if (data.success) {
      errorBox.hidden = true;
      renderShare(data.data);
      content.hidden = false;
    } else {
      content.hidden = true;
      document.getElementById('errorText').textContent =
        data.message + '（ID：' + shareId + '）';
      errorBox.hidden = false;
    }
  } catch (err) {
    content.hidden = true;
    document.getElementById('errorText').textContent = '加载失败：' + err.message;
    errorBox.hidden = false;
  }
}

function renderShare(share) {
  document.getElementById('displayShareId').textContent = share.id;
  document.getElementById('displayViewCount').textContent = share.viewCount;
  document.getElementById('displayTime').textContent = new Date(share.createdAt).toLocaleString('zh-CN');

  const metaExpires = document.getElementById('metaExpires');
  if (share.expiresAt) {
    document.getElementById('displayExpires').textContent = new Date(share.expiresAt).toLocaleString('zh-CN');
    metaExpires.hidden = false;
  } else {
    metaExpires.hidden = true;
  }

  const metaRemaining = document.getElementById('metaRemaining');
  if (share.remainingDownloads !== null && share.remainingDownloads !== undefined) {
    document.getElementById('displayRemaining').textContent = share.remainingDownloads + ' 次';
    metaRemaining.hidden = false;
  } else {
    metaRemaining.hidden = true;
  }

  document.getElementById('textDisplay').hidden = true;
  document.getElementById('fileDisplay').hidden = true;
  document.getElementById('imageDisplay').hidden = true;

  if (share.type === 'text') {
    document.getElementById('textContentDisplay').textContent = share.content;
    document.getElementById('textDisplay').hidden = false;
  } else if (share.type === 'image') {
    document.getElementById('imageContentDisplay').src = share.filePath;
    document.getElementById('imageDisplay').hidden = false;
  } else {
    document.getElementById('fileNameDisplay').textContent = share.originalFileName;
    document.getElementById('fileSizeDisplay').textContent = formatSize(share.fileSize);
    const link = document.getElementById('fileDownloadLink');
    link.href = share.filePath;
    link.download = share.originalFileName;
    document.getElementById('fileDisplay').hidden = false;
  }
}

// ---------- 分享列表 ----------
const TYPE_LABEL = { text: '文本', file: '文件', image: '图片' };

async function loadSharesList() {
  const listEl = document.getElementById('sharesList');
  try {
    const res = await fetch('/api/shares');
    const data = await res.json();
    if (data.success) {
      renderList(data.data);
    } else {
      listEl.innerHTML = '<div class="list-empty">加载失败</div>';
    }
  } catch {
    listEl.innerHTML = '<div class="list-empty">加载失败</div>';
  }
}

function renderList(shares) {
  const listEl = document.getElementById('sharesList');

  if (shares.length === 0) {
    listEl.innerHTML = '<div class="list-empty">还没有分享，去「发布」页创建第一条</div>';
    return;
  }

  listEl.innerHTML = '';
  shares.forEach((share) => {
    const item = document.createElement('div');
    item.className = 'share-item';
    item.addEventListener('click', () => viewShare(share.id));

    const preview = share.type === 'text'
      ? (share.preview || '')
      : (share.originalFileName || share.fileName || '');

    item.innerHTML = `
      <span class="share-item-id"></span>
      <span class="type-badge"></span>
      <div class="share-item-body">
        <div class="share-item-preview"></div>
        <div class="share-item-time"></div>
      </div>
      <span class="share-item-views"></span>
    `;
    item.querySelector('.share-item-id').textContent = share.id;
    item.querySelector('.type-badge').textContent = TYPE_LABEL[share.type] || share.type;
    item.querySelector('.share-item-preview').textContent = preview;

    let timeText = new Date(share.createdAt).toLocaleString('zh-CN');
    if (share.expiresAt) {
      timeText += ' · ' + new Date(share.expiresAt).toLocaleString('zh-CN') + ' 过期';
    }
    if (share.maxDownloads) {
      timeText += ' · 剩 ' + Math.max(share.maxDownloads - share.downloadCount, 0) + ' 次';
    }
    item.querySelector('.share-item-time').textContent = timeText;
    item.querySelector('.share-item-views').textContent = share.viewCount + ' 次';

    listEl.appendChild(item);
  });
}

function viewShare(shareId) {
  switchPage('view');
  document.getElementById('shareIdInput').value = shareId;
  loadShare();
}

// ---------- 工具 ----------
function formatSize(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return (bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1) + ' ' + units[i];
}

let toastTimer = null;
function showToast(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 2400);
}
