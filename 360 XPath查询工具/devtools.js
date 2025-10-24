console.log("[360XPath] devtools.js 开始加载");

chrome.devtools.panels.create(
    "xPath Finder", 
    "icons/16.png", 
    "i18n/" + chrome.i18n.getMessage("@@ui_locale") + "/xpath.html", 
    function(panel) {
        console.log("[360XPath] devtools.js 面板创建成功");
        var _window = null;
        var data = null;
        
        // 创建连接到 background script 的端口
        console.log("[360XPath] devtools.js 准备创建端口连接");
        var port = chrome.runtime.connect({name: "xpathFinder"});
        console.log("[360XPath] devtools.js 创建端口连接:", port.name);
        
        // 监听来自 background script 的消息
        port.onMessage.addListener(function(msg) {
            console.log("[360XPath] devtools.js 收到消息:", msg);
            if (_window) {
                // 确保面板的 render 方法存在
                if (_window.render && typeof _window.render === 'function') {
                    _window.render(msg);
                } else {
                    console.warn("[360XPath] devtools.js 面板 render 方法不存在");
                }
            } else {
                // 缓存消息直到面板准备好
                data = msg;
                console.log("[360XPath] devtools.js 缓存消息:", msg);
            }
        });

        // 监听面板显示事件
        panel.onShown.addListener(function tmp(win) {
            console.log("[360XPath] devtools.js 面板已显示");
            _window = win;
            
            // 正确传递端口到面板
            if (_window) {
                _window.port = port;
                console.log("[360XPath] devtools.js 端口已传递到面板");
            }
            
            // 发送初始化消息到 background script
            var initMsg = {
                command: 'init',
                tabId: chrome.devtools.inspectedWindow.tabId
            };
            console.log("[360XPath] devtools.js 发送初始化消息:", initMsg);
            try {
                port.postMessage(initMsg);
                console.log("[360XPath] devtools.js 初始化消息发送成功");
            } catch (e) {
                console.error("[360XPath] devtools.js 发送初始化消息失败:", e);
            }
            
            // 如果有缓存的数据，发送给面板
            if(data){
                console.log("[360XPath] devtools.js 发送缓存数据到面板:", data);
                if (_window.render && typeof _window.render === 'function') {
                    _window.render(data);
                }
                data = null;
            }
        });
        
        // 监听面板隐藏事件
        panel.onHidden.addListener(function() {
            console.log("[360XPath] devtools.js 面板已隐藏");
        });
        
        // 监听端口断开事件
        port.onDisconnect.addListener(function() {
            console.log("[360XPath] devtools.js 端口断开连接");
            _window = null;
            data = null;
        });
    }
);

console.log("[360XPath] devtools.js 加载完成");