# Purrlord

家里不让养猫，那就养在电脑里。

[English](README.md) | [한국어](README.ko.md) | [日本語](README.ja.md) | 简体中文

Purrlord 把编程智能体的会话变成屏幕底部的猫咪。哪只猫的气泡变黄，就说明那个会话在等你。它在 macOS 上运行，也有面向 Windows 11 的早期版本。[安装方法](#安装)见下文。

![四只猫和一只小猫在工作，其中一只的气泡是黄色的](docs/demo.gif)

它支持 Claude Code、Codex、OpenCode 和 Gemini CLI。没有会话在运行，或者这些工具你一个都不用时，屏幕底部会住着两只家猫。安装之前，可以先[在浏览器里和猫咪玩一会儿](https://purrlord.github.io/purrlord/?lang=zh-Hans)。

## 你会看到什么

每个会话对应一只猫，头顶气泡的颜色表示当前状态。

- 黄色表示轮到你了。如果会话要等你回应才能继续，气泡会显示它的问题或想运行的命令。如果会话只是交来一份汇报，气泡只显示会话名称，可以晚点再看。因出错或额度用完而停下的会话，气泡上会写明。
- 深色表示会话正在工作，气泡上是会话名称。
- 休息中的猫咪没有气泡。安静一小时后，它会离开。

把指针移到猫咪身上，就能看到完整的气泡，比如“正在写代码 · cats.js”“正在跑命令 · pnpm test”“已汇报 · 3分钟前”。指针不在猫咪身上时显示多少内容由你决定，可以全部显示，也可以完全不显示。

点击猫咪，对应的会话就会来到最前面，四种工具都可以。在 Claude 和 Codex 的桌面应用里，打开的是会话本身；在 macOS 自带的“终端”和 iTerm 里是标签页，在 tmux 里是窗格，在其他终端里则是窗口。菜单栏里猫咪图标旁的数字，表示有几个会话要等你回答才能继续。点开后，会话按等待时间从长到短排列，选一个就能直接过去。在设置里定好快捷键后，无论在哪个应用里，都能从等得最久的会话开始依次打开。小猫代表由另一个会话启动的会话，或 Claude Code 会话派去帮忙的子智能体。会话由谁启动，只有 Claude 桌面应用会记录。最多同时有六个会话的猫咪出现，需要你回答的优先入座。

点击猫咪、气泡、玩具和家具以外的地方，点到的是后面的应用。家具挡住视线时，可以拖到一边，也可以在菜单里单独关掉。拿着逗猫棒、激光笔或喷水壶时，屏幕底部的整条区域都会接收点击。

## 猫咪每天做什么

它们在小桌子前敲键盘，抱来文件盖章，在黑板前讲解计划，也会卡住想不出来。有命令在运行时，会有一只猫在猫跑轮里奔跑。休息时，它们揣着爪子趴着、舔毛、做梦、爬猫爬架，偶尔还会像水一样流进鱼缸。

问题放着五分钟不回答，猫咪身边就会多一个杯子。它会看着你，每分钟推一下，到了十分钟，杯子就会被推下去。小猫也一样，只是杯子掉下去时会把自己吓一跳。

你可以拎着后颈把猫咪提起来，晃一晃再松手。右键点击可以抚摸它，拿出逗猫棒、激光笔、毛线球、喷水壶或猫薄荷，也可以换一只猫坐在那里：虎斑猫、三花猫、橘猫、奶牛猫、黑猫、灰猫或白猫，大猫小猫都行。每只猫还有自己的性格：傲娇、黏人、好奇、调皮、悠闲或爱干净，在同一个菜单里可以更换。性格只体现在玩耍和休息时，工作和等你回复的样子都一样。会话结束后，猫会留在家里，再去负责下一个会话。在设置的“猫咪们”里可以给它们起名字、换样子，也可以添一只或送走一只。如果觉得太闹，开启“减弱动态效果”，所有猫咪都会留在原地。

在同一个菜单里，或者在菜单栏的猫咪图标里，点“拍照”就能得到一张可以拿去晒的猫咪照片。应用不截屏，而是自己把画面重新画一遍，所以照片里只有猫和家具，没有气泡、会话名称和其他窗口。照片保存在“图片”文件夹的 `Purrlord` 里，同时复制到剪贴板，可以直接粘贴。

没有会话时，家猫就会出来。默认是两只，也可以在设置里改成一只、三只或不要。它们在地板、猫爬架、猫跑轮和鱼缸之间闲逛，没有气泡，也不计入菜单栏的数字，点击就能抚摸。有会话开始时，它们会离开；最后一个会话结束后，过一会儿又会回来，毛色、年龄和位置都和之前一样。

## 各个工具能提供哪些信息

Purrlord 读取的是这些工具本来就会存在磁盘上的记录，所以记录里写了什么，它才能知道什么。

| | 工作中、提问、完成 | 等待授权 | 你是否看过汇报 |
|---|---|---|---|
| Claude Code | 立即 | 立即 | 仅限 Claude 桌面应用 |
| Codex | 立即 | 15 到 35 秒后 | 没有记录 |
| OpenCode | 立即 | 没有记录 | 大约从 2.3 版开始 |
| Gemini CLI | 立即 | 没有记录 | 没有记录 |

如果工具不记录授权提示，一次调用超过十分钟没有结果，气泡就会变黄，显示“请查看授权弹窗”。如果无从得知你是否看过汇报，猫咪等十分钟后就不再等了。

一直在实际使用的是 Claude Code。Codex 用 0.180 版在 Mac 的终端里跑过真实会话，确认了工作中、提问、等待授权、完成、中断和关闭这几种状态。在 Codex 应用里运行的任务和编辑器扩展还没有确认过。对 OpenCode 和 Gemini CLI 的支持是根据公开的源代码和旧记录编写的，只用虚构的记录测试过，所以状态很可能会出错，[欢迎反馈](https://github.com/purrlord/purrlord/issues/new?template=wrong-state.yml)。Codex 的会话从 2026 年 8 月的版本起才会显示。不支持 Cursor，是因为它的记录里既没有时间，也不标明一轮对话何时结束。这些记录格式都没有公开文档，所以某个工具更新后，Purrlord 对它的判断可能会失效，直到有人在本项目里修复。

如果你用 `CLAUDE_CONFIG_DIR`、`CODEX_HOME`、`GEMINI_CLI_HOME` 或 `XDG_DATA_HOME` 把记录放到了别处，应用也要有同样的变量才能找到。在 shell 里设置的变量，传不到从访达启动的应用；用 `launchctl setenv CODEX_HOME /where/it/is` 可以传到，在下次重启 Mac 之前有效。

## 安装

在 Mac 上需要 macOS 13 或更高版本。目前只在搭载 Apple 芯片、运行 macOS 26 的 Mac 上实际使用过。从 [Releases 页面](https://github.com/purrlord/purrlord/releases)下载适合你的 Mac 的 zip 文件：M 系列芯片选 `apple-silicon`，更早的 Mac 选 `intel`。解压后，把应用拖进“应用程序”文件夹。它没有用 Apple 开发者证书签名，所以第一次打开时会被 macOS 拦下。先打开一次，再到“系统设置”的“隐私与安全性”里选择“仍要打开”。

在 Windows 11 上，从同一页面下载 `windows-setup.exe` 并运行。它同样没有签名，可能会被一个蓝色窗口拦下，点“更多信息”，再点“仍要运行”即可。猫咪图标在任务栏最右侧，一开始可能收在 `^` 里。

也可以让你的编程智能体来装。把下面这句话粘贴到 Claude Code、Codex 或你常用的工具里：

```text
Read https://raw.githubusercontent.com/purrlord/purrlord/main/AGENTS.md and install Purrlord on this computer.
```

第一次启动时会有一段简短的新手引导，让你选择要显示哪些工具的会话，并试着和猫咪互动。在 Mac 上，程序坞里没有图标，设置和帮助都在菜单栏的猫咪图标里。想让猫咪每次开机都在，就在新手引导或设置里打开“开机时自动打开”，它一开始是关着的。不想用了，就先关掉这个开关，从菜单里退出，再把应用移到废纸篓；它自己的设置保存在 `~/Library/Application Support`、`~/Library/WebKit` 和 `~/Library/Caches` 里的 `io.github.purrlord.purrlord` 文件夹。在 Windows 上，从“已安装的应用”里卸载，同名文件夹在 `%APPDATA%` 和 `%LOCALAPPDATA%` 里。拍过的照片会留在“图片”文件夹里。

自行构建需要 [Rust](https://rustup.rs) 1.92 或更高版本、Node.js 20 或更高版本、[pnpm](https://pnpm.io) 10 或更高版本，以及 Apple 的命令行工具（`xcode-select --install`）。克隆下来约 60 MB，大部分是图片。

```bash
git clone --depth 1 https://github.com/purrlord/purrlord.git
cd purrlord/app
pnpm install
pnpm tauri build
open "target/release/bundle/macos/Purrlord.app"
```

没有会话也想看猫咪工作，可以先退出应用，再以演示模式启动，里面有四个虚构的会话：

```bash
PURRLORD_DEMO=1 "target/release/bundle/macos/Purrlord.app/Contents/MacOS/purrlord"
```

## 隐私

与会话有关的任何内容都不会离开你的电脑。应用自身没有访问网络的代码，它的页面不允许加载任何外部内容，也没有遥测。进入 `app` 目录运行 `cargo tree | grep -E "reqwest|hyper"`，找不到任何结果。

只有新版本提醒会访问网络，而且在你开启之前一直是关闭的。开启后，应用会在启动时以及每天一次，用系统自带的 `curl` 向 GitHub 查询最新版本。GitHub 只能看到你的 IP 地址，以及查询来自 Purrlord。应用不会自动下载，只会显示有新版本，点击后打开下载页面。

Windows 安装程序只有在缺少 Microsoft WebView2 时才会下载它，而 Windows 11 自带 WebView2。应用不安装钩子（hook），也不改动这些工具的设置。

它每两秒查看一次下面这些记录，而且只读不写：

- Claude Code：`~/.claude/sessions`、`~/.claude/projects` 里正在进行的对话记录的末尾，以及 `~/Library/Application Support/Claude/claude-code-sessions`（Windows 上是 `%LOCALAPPDATA%\Claude-Data`）里 Claude 桌面应用的会话列表
- Codex：`~/.codex/sessions`、`~/.codex/session_index.jsonl`，以及 `~/.codex/thread-writer-locks` 里的锁
- OpenCode：`~/.local/share/opencode` 里的数据库，仅在 OpenCode 运行时读取
- Gemini CLI：`~/.gemini/tmp`

它写入的内容只留在自己的设置里：你的选择、每只猫的名字、毛色、性格、和你有多亲近、哪天来的，猫的位置，以及最近 300 个会话的 id，这样每个会话都能一直对应同一只猫。打开“开机时自动打开”后，应用会加入 Mac 的登录项或 Windows 的启动应用，关掉就会移除。它不保存会话名称，也不保存任何对话内容。只有你自己拍的照片会存到“图片”文件夹的 `Purrlord` 里，并放进剪贴板。在 Mac 上点击猫咪时，它会通过 `ps`、`lsof` 查找会话在哪里运行，在 tmux 里还会用到 `tmux`。要把“终端”或 iTerm 的标签页切到最前面时，macOS 会询问一次是否允许。

## 占用多少资源

屏幕上有六只猫、猫跑轮和猫爬架时，应用和它的网页视图合计占用单个核心的约 5%，内存 214 至 222 MB，这是 2026 年 12 月在一台 Apple 芯片的 Mac 上测得的。被全屏应用挡住时，它会停下来，几乎不占资源。使用电池时，猫咪的动画帧数减半。应用大小约 60 MB，几乎全是图片。

## 还没做到的

- 还不支持 Linux。
- Windows 版刚刚做好。应用已经在 Windows 11 上安装并在屏幕上试用过，但还没有人连续用过一天。在 WSL 里运行的会话，要先在设置里打开才会有猫，而且只支持 Claude Code 和 Codex，目前只用虚构的记录测试过。在 Windows Terminal 里，只有标题不重复的标签页才能直接切换过去。
- 点击跳转一直在 Claude 桌面应用上使用，也在 Mac 上用 Codex 试过，包括它的桌面应用、“终端”的窗口和 tmux。OpenCode 在“终端”的窗口里试过。Gemini CLI 和 iTerm 只用虚构的进程列表测试过。没有窗口的会话，例如没有在任何终端里显示的 tmux，点击时会直接说明。在 Windows 上，点击可能找不到终端里 Codex 的窗口，因为 Codex 有时会把这类会话交给后台的服务器。如果 Codex 的桌面应用开着，会话会在那里打开。
- 猫咪一次只出现在一个屏幕上。默认是主显示器，可以在设置里换成别的屏幕。

## 参与贡献

如果系统语言是英语、日语、韩语或简体中文，应用会自动使用该语言，也可以在设置里从这四种语言中选择。增加一种语言只需要一个文本文件，增加一种毛色则需要一整套图片，做法都写在 [CONTRIBUTING.md](CONTRIBUTING.md)（英文）里。应用怎样读取会话、怎样让猫咪动起来，写在 [docs/how-it-works.ko.md](docs/how-it-works.ko.md)（韩文）里。

## 许可证

代码采用 [MIT 许可证](LICENSE)，图片采用 [CC BY 4.0](LICENSE-art)。图片由 AI 制作：静态图和大部分动作的帧来自 Gemini 和 ChatGPT，另一些动作取自 Gemini 生成的短视频，之后再由人工和脚本裁剪、修正、拼接而成。在浏览器里和猫咪玩的页面使用 SUITE 字体，它采用 [SIL Open Font License](site/fonts/OFL.txt)。

Purrlord 与 Anthropic、OpenAI、Google 以及 OpenCode 的开发者均无关联。文中提到这些名称，只是为了说明它能配合哪些工具使用。
