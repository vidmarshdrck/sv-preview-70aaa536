(function () {
  var toggle = document.querySelector(".nav-toggle");
  var nav = document.getElementById("site-nav");
  if (toggle && nav) {
    function setOpen(open) {
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      nav.classList.toggle("is-open", open);
      var label = toggle.querySelector(".sr-only");
      if (label) label.textContent = open ? "Close menu" : "Menu";
    }
    toggle.addEventListener("click", function () {
      setOpen(toggle.getAttribute("aria-expanded") !== "true");
    });
    nav.addEventListener("click", function (e) {
      if (e.target.closest("a")) setOpen(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") setOpen(false);
    });
  }

  var root = document.querySelector("[data-slider]");
  if (root) {
    var slides = Array.prototype.slice.call(root.querySelectorAll("[data-slide]"));
    if (slides.length) {
      var i = 0;
      var currentEl = root.querySelector("[data-current]");
      var text = root.querySelector(".slide-text");
      function show(n) {
        i = (n + slides.length) % slides.length;
        slides.forEach(function (s, k) { s.hidden = k !== i; });
        if (currentEl) currentEl.textContent = String(i + 1).padStart(2, "0");
        if (!text) return;
        text.textContent = "";
        var title = slides[i].getAttribute("data-title") || "";
        var blurb = slides[i].getAttribute("data-blurb") || "";
        if (title) {
          var h = document.createElement("p");
          h.className = "slide-title";
          h.textContent = title;
          text.appendChild(h);
        }
        if (blurb) {
          var p = document.createElement("p");
          p.className = "slide-blurb";
          p.textContent = blurb;
          text.appendChild(p);
        }
      }
      root.addEventListener("click", function (e) {
        var b = e.target.closest("[data-dir]");
        if (!b) return;
        show(i + Number(b.getAttribute("data-dir")));
      });
      root.addEventListener("keydown", function (e) {
        if (e.key === "ArrowRight") { e.preventDefault(); show(i + 1); }
        else if (e.key === "ArrowLeft") { e.preventDefault(); show(i - 1); }
      });
    }
  }
})();
