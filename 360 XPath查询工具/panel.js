console.log("[360XPath] panel.js 调用");
// Global variables.
var enableEl, queryEl, resultsEl, nodeCountEl, nodeCountText;
var port; // 存储端口连接
var targetSmartMode = true;  // 模式按钮的目标：点击后路径框会被改写成智能缩写(true)或完整路径(false)
var evaluateTimer = null;    // 路径框编辑后的求值防抖定时器
var EVALUATE_DEBOUNCE_MS = 200;

// Used by handleMouseMove() to enforce a cooldown period on relocate.
var mostRecentRelocateTimeInMs = 0;

/**
 * 请求页面对指定表达式求值，结果由页面回传后写入结果框，本函数不直接碰结果框。
 * @param {string} query 待求值的 XPath 表达式
 */
var evaluateQuery = function(query) {
  console.log("[360XPath] panel.js evaluateQuery 调用:", query);
  if (!port) {
    console.warn("[360XPath] panel.js 端口未连接");
    return;
  }
  
  var request = {
    'command': 'evaluate',
    'query': query,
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

/**
 * 路径框编辑防抖：连续敲击只在停顿后求值一次。
 * 不防抖的话每个字符都会触发一次 clearHighlights + document.evaluate，页面高亮会疯狂闪烁。
 */
function onQueryInput() {
  if (evaluateTimer) {
    clearTimeout(evaluateTimer);
  }
  evaluateTimer = setTimeout(function() {
    evaluateTimer = null;
    evaluateQuery(queryEl ? queryEl.value : '');
  }, EVALUATE_DEBOUNCE_MS);
}

/**
 * 模式按钮专用：请求页面按目标模式对路径框当前表达式现算，结果由页面覆盖回路径框。
 * @param {string} mode 'smart' 生成智能缩写，'original' 生成完整路径
 */
function requestTransform(mode) {
  if (!port) {
    console.warn("[360XPath] panel.js 端口未连接");
    return;
  }
  var request = {
    'command': 'transform',
    'query': queryEl ? queryEl.value : '',
    'mode': mode,
    'tabId': chrome.devtools.inspectedWindow.tabId
  };
  console.log("[360XPath] panel.js 发送 transform 请求:", request);
  try {
    port.postMessage(request);
  } catch (e) {
    console.error("[360XPath] panel.js 发送 transform 请求失败:", e);
  }
}

var enableconQuery = function(event) {
  console.log("[360XPath] panel.js enableconQuery 调用");
  if (event) {
    // 阻止 <a href="#"> 的默认跳转行为
    event.preventDefault();
  }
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
        queryEl.addEventListener('input', onQueryInput);
        enableEl.addEventListener('click', enableconQuery);
        var toggleBtn = document.getElementById('toggle-btn');
        if (toggleBtn) {
            toggleBtn.addEventListener('click', window.toggleMode);
        }
        console.log("[360XPath] panel.js 事件监听器已绑定");
    } else {
        console.error("[360XPath] panel.js 无法找到必要的元素");
    }
    
    console.log("[360XPath] panel.js 初始化完成");
}

/**
 * 模式按钮：只处理路径框当前的表达式 —— 请求页面按目标模式现算后覆盖回路径框。
 * 按钮文字表示"点击后将生成什么"，因此先用旧目标算出本次模式，再翻转目标。
 */
window.toggleMode = function() {
  var mode = targetSmartMode ? 'smart' : 'original';
  targetSmartMode = !targetSmartMode;

  var btn = document.getElementById('toggle-btn');
  if (btn) {
    btn.textContent = targetSmartMode ? '智能' : '原始';
    btn.title = targetSmartMode ? '把路径框中的表达式缩写为智能 XPath'
                                 : '把路径框中的表达式还原为完整路径';
  }
  requestTransform(mode);
};
function render( request ){
    console.log("[360XPath] panel.js 渲染数据:", request);
    if( request.command == 'update' ) {
        // query 非 null 表示页面要求覆盖路径框：右键 Get xPath 拿到了新表达式，
        // 或模式按钮现算出了新形态。结果已随本消息带回，只写入、不重复求值。
        if (request['query'] != null && queryEl) {
          // 丢弃挂起的编辑求值，否则旧输入会在新表达式之后被求值并覆盖回去
          if (evaluateTimer) {
            clearTimeout(evaluateTimer);
            evaluateTimer = null;
          }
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