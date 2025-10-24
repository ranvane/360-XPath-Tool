(function() {
    if (window.xh && window.xh.initialized) {
        console.log("[XPath Finder] 已启用，无需重复加载。");
        return;
    }

    window.xh = window.xh || {};
    window.xh.initialized = true;

    console.log("[XPath Finder] 启用 enable.js");

    // 创建一个全局函数，用于获取元素的 XPath
    window.xh.makeQueryForElement = function(element) {
        if (!element) return null;
        var paths = [];

        for (; element && element.nodeType == 1; element = element.parentNode) {
            var index = 0;
            for (var sibling = element.previousSibling; sibling; sibling = sibling.previousSibling) {
                if (sibling.nodeType === Node.DOCUMENT_TYPE_NODE)
                    continue;

                if (sibling.nodeName === element.nodeName)
                    ++index;
            }

            var tagName = element.nodeName.toLowerCase();
            var pathIndex = (index ? "[" + (index + 1) + "]" : "");
            paths.splice(0, 0, tagName + pathIndex);
        }

        return paths.length ? "/" + paths.join("/") : null;
    };

    // 鼠标悬停时高亮元素
    let lastElem = null;
    let lastBg = "";

    function highlightElement(e) {
        if (lastElem) lastElem.style.outline = lastBg;

        lastElem = e.target;
        lastBg = lastElem.style.outline;
        lastElem.style.outline = "2px solid #f00";
    }

    function clearHighlight() {
        if (lastElem) {
            lastElem.style.outline = lastBg;
            lastElem = null;
        }
    }

    document.addEventListener("mouseover", highlightElement, true);
    document.addEventListener("mouseout", clearHighlight, true);

    console.log("[XPath Finder] 页面元素高亮已启用");
})();
