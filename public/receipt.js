'use strict';

(function () {
  const print = () => {
    try { window.print(); } catch (e) { /* brauzer chop etishni bloklagan */ }
  };

  // Chek faqat ko'rsatiladi. Chop etish faqat foydalanuvchi tugmani bosganda boshlanadi.
  document.querySelectorAll('[data-print]').forEach((btn) => {
    btn.addEventListener('click', print);
  });
})();
