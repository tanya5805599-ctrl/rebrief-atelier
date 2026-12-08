# 把 Rebrief Atelier 提交到 GitHub

使用刚解压的交付包上传，项目根目录能同时看到 `server.py`、`public/`、`examples/` 和 `README.md`。仓库链接用于分发代码，老师下载后可以使用自己的 API 配置。

## 第一次提交，用 GitHub 网页

1. 登录 GitHub，打开[新建仓库](https://github.com/new)。仓库名可以填 `rebrief-atelier`，描述可填「面向品牌物料设计的 Agent 工作台，支持设计资料原文检索、跨媒介创作与版本复盘」。
2. 选 **Public**，老师可以通过链接查看。选 **Private** 时，在发布后从 **Settings → Collaborators** 邀请老师的 GitHub 账号。创建空仓库时让 README、.gitignore 和 License 选项保持为空，使用代码包已有的文件。
3. 在空仓库首页点 **uploading an existing file**。仓库已有文件时，使用 **Add file → Upload files**。
4. 用 Finder 打开刚解压的项目文件夹，按 **⌘ + Shift + .** 显示隐藏文件。将**文件夹内的源文件和子目录**一起拖入网页，并带上包内的 `.gitignore`。上传列表中 `server.py` 应位于根目录，`public/app.js` 应位于 `public/` 下。提交内容使用原始交付包，个人 API Key、项目备份与私人资料留在本机。
5. 填写提交信息，例如 `提交品牌物料设计工作台`，确认提交到 `main`。仓库首页能展开 README，并直接看到 `server.py` 后，复制地址栏中的仓库链接交给老师。

若网页提示一次最多选择 100 个文件，可按目录分批提交，或使用下面的 GitHub Desktop 流程。[GitHub 文件上传说明](https://docs.github.com/en/repositories/working-with-files/managing-files/adding-a-file-to-a-repository)

## 使用 GitHub Desktop

适合还要持续改代码的项目。

1. 安装并登录 [GitHub Desktop](https://desktop.github.com/)。在 **File → New Repository** 创建 `rebrief-atelier`，选择一个新的本地目录。
2. 在 **Repository → Show in Finder** 打开刚创建的仓库，把交付包内部的文件、子目录和 `.gitignore` 复制进去。两者的根目录现在都应直接包含 `server.py`。
3. 回到 GitHub Desktop，在 **Changes** 核对清单，填写 Summary，点击 **Commit to main**。再点击 **Publish repository**。需要公开链接时取消勾选 **Keep this code private**。
4. 发布后在 **Repository → View on GitHub** 打开仓库并复制链接。以后在这个仓库目录修改代码，提交后点 **Push origin** 即可同步。

若已按网页方式创建仓库，可在 GitHub Desktop 选择 **File → Clone Repository** 下载该仓库，再修改并推送。[GitHub Desktop 官方教程](https://docs.github.com/en/desktop/overview/creating-your-first-repository-using-github-desktop)

## 老师怎么运行

在仓库点击 **Code → Download ZIP**，完整解压，然后进入包含 `server.py` 的文件夹。如果使用 Mac，可在终端输入 `python3 `（最后保留一个空格），将 Finder 里的 `server.py` 拖进终端，再按回车。也可以在该文件夹的终端执行：

```bash
python3 server.py
```

需要 Python 3.10 或更新版本。Windows 启动命令为 `py -3 server.py`。保持终端窗口打开，用浏览器访问 [本地工作台](http://127.0.0.1:8502/)。资料检索和概念预览可直接体验，调用外部模型时再在页面输入自己的 Key。这个本机地址始终指向当前访问者的电脑。

GitHub Pages 只提供静态托管。源码仓库中附带的 Python 后端需要在使用者电脑或支持 Python 的服务器上运行。[GitHub Pages 官方说明](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)
