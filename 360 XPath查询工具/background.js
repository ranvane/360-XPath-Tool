var domain_pattern = /^https?:\/\/([^\/]+)/;
var domains_map = {};
var script_src = chrome.runtime.getURL('enable.js');
var inject_script =
    "var script = document.createElement('script');\
    script.src = '" + script_src + "';\
    document.body.appendChild(script);"
var script = {
    code: inject_script,
    allFrames: true
};

var ports = {};

// 当插件安装或更新时创建上下文菜单
chrome.runtime.onInstalled.addListener(function () {
  chrome.contextMenus.create({
    id: "get_xpath_menu",
    title: "Get xPath",
    contexts: ["all"]
  });
});

// 监听上下文菜单点击事件
chrome.contextMenus.onClicked.addListener(function (info, tab) {
  if (info.menuItemId === "get_xpath_menu") {
    getXPath(info, tab);
  }
});

function getXPath(info, tab) {
    //xh.makeQueryForElement
    if (tab.id in ports) {
        var msg = {
            command: "getXPath",
            tabId: tab.id 
        };
        var inspectedId = tab.id;
        //传递消息给content script
        chrome.tabs.sendMessage(inspectedId, msg, function(response) {
            
        });
    }else{
        // 使用通知替代alert
        chrome.notifications.create({
            type: 'basic',
            iconUrl: 'icons/48.png',
            title: 'XPath查询工具',
            message: chrome.i18n.getMessage('noPanel')
        });
    }
}

// 接受content script的消息
chrome.runtime.onMessage.addListener(function( request, sender, response ){
    //传值给 panel
    var tabId = sender.tab ? sender.tab.id : null;
    if (tabId && tabId in ports) {
        ports[ tabId ].postMessage(request);
    }
});

// 接受devtools.panel连接Port，绑定Port消息响应
chrome.runtime.onConnect.addListener(function(port) {
    if ( port.name !== "xpathFinder" ){
        return;
    }

    var extensionListener = function( msg, sender, sendResponse ) {
        if ( msg.command === "init" ) {
            ports[ msg.tabId ] = port;
        }else if ( msg.command === "evaluate" ) {
            var inspectedId = msg.tabId;
            //传递消息给content script
            chrome.tabs.sendMessage(inspectedId, msg, function(response) {

            });
        }else if ( msg.command === "enablecon" ) {
            var inspectedId = msg.tabId;
            chrome.scripting.executeScript({
                target: {tabId: inspectedId, allFrames: true},
                files: ['enable.js']
            });
        }else{
            port.postMessage(msg)
        }
    }
    
    // Remove port when destroyed (eg when devtools instance is closed)
    port.onDisconnect.addListener(function( port ) {
        port.onMessage.removeListener(extensionListener);
        
        var disconnectedTabId = null;
        for( var id in ports ){
            if (ports[ id ] == port) {
                disconnectedTabId = id;
                delete ports[ id ];
                break;
            }
        }
        
        // 当开发者工具关闭时，清除页面上的高亮显示
        if (disconnectedTabId) {
            chrome.tabs.sendMessage(parseInt(disconnectedTabId), {
                command: "clearHighlights"
            }, function(response) {
                if (chrome.runtime.lastError) {
                    console.log("清除高亮时出错: " + chrome.runtime.lastError.message);
                } else {
                    console.log("已清除页面高亮显示");
                }
            });
        }
    });

    port.onMessage.addListener(extensionListener);
});