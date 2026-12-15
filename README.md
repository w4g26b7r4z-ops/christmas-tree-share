# Grand Luxury Christmas Tree · 分享制作台

打开 GitHub Pages 编辑器。用桌面左栏和资源管理区，或手机底部「设置」，调整祝福、字体、颜色和雪花，批量上传照片，选择 MP3。点「生成分享」后复制 HTTPS 链接。

发布会话首次需要目标仓库的细粒度 GitHub 令牌，授权范围为此仓库的 Contents 读写。把令牌输在发布窗口，保留该窗口便可继续一键发布。令牌仅留在发布页的内存。接收者直接打开完整链接，在手机上点「播放音乐」开启声音。点击「开启手势」才会申请摄像头权限，底部按钮也能聚合、散开和查看照片。

每条链接是一份独立快照。每次最多 36 张照片，MP3 最大 9 MiB，编码后整体最大 18 MiB。分享文件以 AES-GCM 加密后保存在本仓库的 `shares` 分支，密钥位于链接的井号后面。分享给谁，谁就可以打开和转发。请以完整链接为准，GitHub Pages 单独的根地址是编辑器。浏览器在同一设备保存未发布的草稿。

原版场景为 [Hwescon/christmas-tree-v17.6](https://github.com/Hwescon/christmas-tree-v17.6)，来源见 [原始飞书文档](https://my.feishu.cn/wiki/XJlawBeOOiBFStk7yAfcYYcXngk)。原文注明个人娱乐或学习使用。本仓库保存分享适配代码，浏览器从原仓库读取固定版本的网页并校验内容。原版的 Three.js、MediaPipe 和字体仍通过其依赖服务加载。
