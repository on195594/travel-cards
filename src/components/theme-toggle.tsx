"use client";

export function ThemeToggle({ variant = "light" }: { variant?: "light" | "dark" }) {
  function toggleTheme() {
    const root = document.documentElement;
    const theme = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = theme;
    try {
      localStorage.setItem("travel-cards-theme", theme);
    } catch {}
  }

  return (
    <button
      className={variant === "dark" ? "theme-toggle theme-toggle-dark" : "theme-toggle"}
      type="button"
      onClick={toggleTheme}
      aria-label="切换日间或夜间模式"
    >
      <svg
        className="show-when-light"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
      </svg>
      <svg
        className="show-when-dark"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      </svg>
      <span className="theme-toggle-label show-when-light">夜间</span>
      <span className="theme-toggle-label show-when-dark">日间</span>
    </button>
  );
}
