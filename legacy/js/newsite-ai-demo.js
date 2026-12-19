/* Tiny demo interaction for the AI Studio live preview mock-up. */
document.addEventListener("DOMContentLoaded", function () {
  var nameInput = document.getElementById("name");
  var brief = document.getElementById("biz");
  var previewBrand = document.getElementById("preview-brand");
  var previewCopy = document.getElementById("preview-copy");

  if (nameInput && previewBrand) {
    nameInput.addEventListener("input", function () {
      previewBrand.textContent = nameInput.value || "YOUR STORE";
    });
  }
  if (brief && previewCopy) {
    brief.addEventListener("input", function () {
      previewCopy.textContent = brief.value || "Your story, your collection, your way.";
    });
  }

  var buttons = document.querySelectorAll("#templates button");
  Array.prototype.forEach.call(buttons, function (btn) {
    btn.addEventListener("click", function () {
      Array.prototype.forEach.call(buttons, function (b) { b.classList.remove("active"); });
      btn.classList.add("active");
      if (previewBrand && btn.getAttribute("data-name")) {
        previewBrand.textContent = btn.getAttribute("data-name");
      }
    });
  });
});
