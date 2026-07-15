const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// 创建上传目录
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// 配置 multer
const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const name = Date.now() + '-' + Math.random().toString(36).substring(7);
    cb(null, name + ext);
  }
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 500 * 1024 * 1024 } // 500MB 限制
});

// 内存存储分享数据
const shares = new Map();

// 中间件
app.use(cors());
app.use(express.json());
app.use(express.static('public'));
// 注意：uploads 不做静态托管，文件必须经过 /api/download/:id 以便计数和销毁

// 生成短ID
function generateShareId() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

// ---------- 生命周期管理 ----------
const RETENTION_MIN = 60;                 // 最短 1 分钟
const RETENTION_MAX = 30 * 24 * 3600;     // 最长 30 天

function parseRetention(value) {
  const seconds = parseInt(value, 10);
  if (!Number.isFinite(seconds) || seconds <= 0) return null; // 不限时长
  return Math.min(Math.max(seconds, RETENTION_MIN), RETENTION_MAX);
}

function parseMaxDownloads(value) {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n) || n <= 0) return null; // 不限次数
  return Math.min(n, 1000);
}

function isExpired(share) {
  return share.expiresAt !== null && Date.now() > share.expiresAt;
}

// 销毁分享：删除磁盘文件 + 内存记录，此后该 ID 不再有效
function destroyShare(share) {
  if (share.filePath) {
    const abs = path.join(__dirname, share.filePath);
    fs.unlink(abs, (err) => {
      if (err && err.code !== 'ENOENT') {
        console.error(`删除文件失败 [${share.id}]:`, err.message);
      }
    });
  }
  shares.delete(share.id);
  console.log(`分享已销毁: ${share.id} (${share.type})`);
}

// 每分钟巡检一次，清理已到期的分享
setInterval(() => {
  for (const share of shares.values()) {
    if (isExpired(share)) destroyShare(share);
  }
}, 60 * 1000);

// multer 底层按 latin1 解码 multipart 文件名，中文名需转回 UTF-8
function decodeFileName(name) {
  if (!name) return null;
  return Buffer.from(name, 'latin1').toString('utf8');
}

// API: 创建分享
app.post('/api/share', upload.single('file'), (req, res) => {
  try {
    const shareId = generateShareId();
    const { type, content, fileName, retention, maxDownloads } = req.body;
    const originalName = req.file ? decodeFileName(req.file.originalname) : null;
    const retentionSec = parseRetention(retention);

    const shareData = {
      id: shareId,
      type: type, // 'text', 'file', 'image'
      createdAt: new Date().toISOString(),
      content: content || null,
      fileName: fileName || originalName,
      filePath: req.file ? `/uploads/${req.file.filename}` : null,
      originalFileName: originalName,
      fileSize: req.file ? req.file.size : null,
      ipAddress: req.ip,
      viewCount: 0,
      expiresAt: retentionSec ? Date.now() + retentionSec * 1000 : null,
      maxDownloads: parseMaxDownloads(maxDownloads),
      downloadCount: 0
    };

    shares.set(shareId, shareData);

    res.json({
      success: true,
      shareId: shareId,
      message: '分享成功'
    });
  } catch (error) {
    console.error('分享失败:', error);
    res.status(500).json({
      success: false,
      message: '分享失败: ' + error.message
    });
  }
});

// API: 获取分享内容
app.get('/api/share/:id', (req, res) => {
  const shareId = req.params.id.toUpperCase();
  const share = shares.get(shareId);

  if (!share || isExpired(share)) {
    if (share) destroyShare(share);
    return res.status(404).json({
      success: false,
      message: '分享不存在或已过期'
    });
  }

  share.viewCount += 1;

  // 文本分享的内容随本次响应交付，直接计入次数；文件/图片在下载时计数
  if (share.type === 'text' && share.maxDownloads) {
    share.downloadCount += 1;
  }

  const payload = {
    ...share,
    // 对外只暴露计数下载入口，不暴露磁盘路径
    filePath: share.filePath ? `/api/download/${share.id}` : null,
    remainingDownloads: share.maxDownloads
      ? Math.max(share.maxDownloads - share.downloadCount, 0)
      : null
  };

  if (share.type === 'text' && share.maxDownloads && share.downloadCount >= share.maxDownloads) {
    destroyShare(share); // 本次响应正常返回，此后 ID 失效
  }

  res.json({
    success: true,
    data: payload
  });
});

// API: 下载文件/图片（计数，达到上限后销毁）
app.get('/api/download/:id', (req, res) => {
  const shareId = req.params.id.toUpperCase();
  const share = shares.get(shareId);

  if (!share || !share.filePath || isExpired(share)) {
    if (share && isExpired(share)) destroyShare(share);
    return res.status(404).json({ success: false, message: '分享不存在或已过期' });
  }

  if (share.maxDownloads && share.downloadCount >= share.maxDownloads) {
    destroyShare(share);
    return res.status(410).json({ success: false, message: '下载次数已用完，分享已失效' });
  }

  share.downloadCount += 1;
  const absPath = path.join(__dirname, share.filePath);

  res.download(absPath, share.originalFileName || 'download', (err) => {
    if (err && !res.headersSent) {
      res.status(404).json({ success: false, message: '文件不存在' });
      return;
    }
    // 传输完成后再销毁，保证最后一次下载完整
    if (share.maxDownloads && share.downloadCount >= share.maxDownloads) {
      destroyShare(share);
    }
  });
});

// API: 获取所有分享列表
app.get('/api/shares', (req, res) => {
  // 先清理到期的分享，列表里不出现已失效条目
  for (const share of shares.values()) {
    if (isExpired(share)) destroyShare(share);
  }

  const sharesList = Array.from(shares.values())
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map(share => ({
      id: share.id,
      type: share.type,
      createdAt: share.createdAt,
      viewCount: share.viewCount,
      fileName: share.fileName,
      originalFileName: share.originalFileName,
      fileSize: share.fileSize,
      expiresAt: share.expiresAt,
      maxDownloads: share.maxDownloads,
      downloadCount: share.downloadCount,
      preview: share.type === 'text' ? share.content.substring(0, 100) : null
    }));

  res.json({
    success: true,
    data: sharesList,
    total: sharesList.length
  });
});

// API: 删除分享（可选）
app.delete('/api/share/:id', (req, res) => {
  const shareId = req.params.id.toUpperCase();
  const share = shares.get(shareId);

  if (!share) {
    return res.status(404).json({
      success: false,
      message: '分享不存在'
    });
  }

  destroyShare(share);

  res.json({
    success: true,
    message: '分享已删除'
  });
});

// 健康检查
app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.listen(PORT, () => {
  console.log(`
╔════════════════════════════════════════╗
║   内网文件分享面板已启动               ║
║   访问地址: http://localhost:${PORT}  ║
║   或者使用你的内网IP:${PORT}           ║
║   例如: http://192.168.x.x:${PORT}    ║
╚════════════════════════════════════════╝
  `);
});

// 优雅关闭
process.on('SIGTERM', () => {
  console.log('服务器关闭中...');
  process.exit(0);
});
