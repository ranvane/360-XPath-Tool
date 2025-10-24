console.log("[360XPath] panel.js 调用");
// Global variables.
var enableEl, queryEl, resultsEl, nodeCountEl, nodeCountText;
var port; // 存储端口连接

// Used by handleMouseMove() to enforce a cooldown period on relocate.
var mostRecentRelocateTimeInMs = 0;

var evaluateQuery = function() {
  console.log("[360XPath] panel.js evaluateQuery 调用");
  if (!port) {
    console.warn("[360XPath] panel.js 端口未连接");
    return;
  }
  
  var request = {
    'command': 'evaluate',
    'query': queryEl ? queryEl.value : '',
    'tabId': chrome.devtools.inspectedWindow.tabId
  };
  console.log("[360XPath] panel.js 发送 evaluate 请求:", request);
  try {
    port.postMessage(request);
    console.log("[360XPath] panel.js evaluate 请求发送成功");
  } catch (e) {
    console.error("[360XPath] panel.js 发送 evaluate 请求失败:", e);
  }
};

var enableconQuery = function() {
  console.log("[360XPath] panel.js enableconQuery 调用");
  if (!port) {
    console.warn("[360XPath] panel.js 端口未连接");
    return;
  }
  
  var request = {
    'command': 'enablecon',
    'tabId': chrome.devtools.inspectedWindow.tabId
  };
  console.log("[360XPath] panel.js 发送 enablecon 请求:", request);
  try {
    port.postMessage(request);
    console.log("[360XPath] panel.js enablecon 请求发送成功");
  } catch (e) {
    console.error("[360XPath] panel.js 发送 enablecon 请求失败:", e);
  }
};

function init(){
    console.log("[360XPath] panel.js 初始化开始");
    
    // 获取端口连接 - 这里会在面板显示时由 devtools.js 设置
    // 注意：在 init 调用时，端口可能还没有设置
    
    queryEl = document.getElementById('query');
    resultsEl = document.getElementById('results');
    nodeCountEl = document.getElementById('node-count');
    enableEl = document.getElementById('enablecon');

    nodeCountText = document.createTextNode('0');
    if (nodeCountEl) {
        nodeCountEl.appendChild(nodeCountText);
    }
    
    if (queryEl && enableEl) {
        queryEl.addEventListener('keyup', evaluateQuery);
        queryEl.addEventListener('mouseup', evaluateQuery);
        enableEl.addEventListener('keyup', enableconQuery);
        enableEl.addEventListener('mouseup', enableconQuery);
        console.log("[360XPath] panel.js 事件监听器已绑定");
    } else {
        console.error("[360XPath] panel.js 无法找到必要的元素");
    }
    
    console.log("[360XPath] panel.js 初始化完成");
}

/**
 * 渲染数据
 */
function render( request ){
    console.log("[360XPath] panel.js 渲染数据:", request);
    if( request.command == 'update' ) {
        if (request['query'] !== null && queryEl) {
          queryEl.value = request['query'];
        }
        if (request['results'] !== null && resultsEl) {
          resultsEl.value = request['results'][0];
          if (nodeCountText) {
            nodeCountText.nodeValue = request['results'][1];
          }
        }
    }
}

function windowHeight() {
    var de = document.documentElement;
    return self.innerHeight||(de && de.clientHeight)||document.body.clientHeight;
}

function doresize(){
    var wh=windowHeight();
    var contentEl = document.getElementById("content");
    var queryEl = document.getElementById("query");
    if (contentEl && queryEl) {
        contentEl.style.height = (wh - queryEl.offsetTop - 10)+"px";
    }
}

window.onresize=function(){
    doresize();
}

window.onload = function(){
    console.log("[360XPath] panel.js 窗口加载完成");
    doresize();
    init();
};

// 添加一个全局函数，让 devtools.js 可以设置端口
window.setPort = function(newPort) {
    console.log("[360XPath] panel.js 设置端口");
    port = newPort;
};