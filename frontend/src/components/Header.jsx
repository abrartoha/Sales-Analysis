import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { useAuth } from "../context/AuthContext";
import { Search, Bell, Moon, Sun, Menu, X } from "lucide-react";

export default function Header() {
  const { darkMode, toggleDarkMode, notifications, markAlertRead, markAllRead, toggleMobileSidebar } =
    useApp();
  const { user } = useAuth();
  const initials = user?.name
    ? user.name
        .split(" ")
        .map((w) => w[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "?";
  const [showNotifications, setShowNotifications] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const navigate = useNavigate();
  const dropdownRef = useRef(null);
  const mobileSearchRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(e) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setShowNotifications(false);
      }
      if (mobileSearchRef.current && !mobileSearchRef.current.contains(e.target)) {
        setMobileSearchOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function handleSearch(e) {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate("/chat", { state: { question: searchQuery } });
      setSearchQuery("");
      setMobileSearchOpen(false);
    }
  }

  return (
    <header className="bg-white dark:bg-slate-800 shadow-sm border-b border-gray-200 dark:border-slate-700 px-4 py-3 flex items-center gap-3">
      {/* Hamburger — mobile only */}
      <button
        onClick={toggleMobileSidebar}
        className="md:hidden p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg transition-colors shrink-0"
        aria-label="Open menu"
      >
        <Menu size={20} />
      </button>

      {/* Search — hidden on mobile unless expanded */}
      <form
        onSubmit={handleSearch}
        className="hidden sm:flex items-center bg-gray-100 dark:bg-slate-700 rounded-lg px-3 py-2 flex-1 max-w-sm lg:max-w-md"
      >
        <Search size={16} className="text-gray-500 dark:text-slate-400 mr-2 shrink-0" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder='Ask: "Why are my sales low?"'
          className="bg-transparent border-none outline-none w-full text-sm text-gray-800 dark:text-white placeholder-gray-400"
        />
      </form>

      {/* Mobile search toggle */}
      <div className="sm:hidden relative flex-1" ref={mobileSearchRef}>
        {mobileSearchOpen ? (
          <form
            onSubmit={handleSearch}
            className="flex items-center bg-gray-100 dark:bg-slate-700 rounded-lg px-3 py-2 w-full"
          >
            <Search size={15} className="text-gray-500 dark:text-slate-400 mr-2 shrink-0" />
            <input
              autoFocus
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ask anything…"
              className="bg-transparent border-none outline-none w-full text-sm text-gray-800 dark:text-white placeholder-gray-400"
            />
            <button type="button" onClick={() => setMobileSearchOpen(false)} className="ml-1 text-gray-400">
              <X size={15} />
            </button>
          </form>
        ) : (
          <button
            onClick={() => setMobileSearchOpen(true)}
            className="p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
            aria-label="Search"
          >
            <Search size={20} />
          </button>
        )}
      </div>

      {/* Spacer on desktop when search is present */}
      <div className="flex-1 hidden sm:block" />

      {/* Right-side controls */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={toggleDarkMode}
          className="p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-full transition-colors"
          aria-label="Toggle dark mode"
        >
          {darkMode ? <Sun size={20} /> : <Moon size={20} />}
        </button>

        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            className="relative p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-full transition-colors"
            aria-label="Notifications"
          >
            <Bell size={20} />
            {notifications.length > 0 && (
              <span className="absolute top-1 right-1 bg-red-500 w-2.5 h-2.5 rounded-full" />
            )}
          </button>

          {showNotifications && (
            <div className="absolute right-0 top-12 w-80 max-w-[calc(100vw-2rem)] bg-white dark:bg-slate-800 rounded-lg shadow-xl border border-gray-200 dark:border-slate-700 z-50">
              <div className="p-3 border-b border-gray-200 dark:border-slate-700 flex justify-between items-center">
                <span className="font-semibold text-sm text-gray-800 dark:text-white">Notifications</span>
                {notifications.length > 0 && (
                  <button onClick={markAllRead} className="text-xs text-blue-600 hover:text-blue-800">
                    Mark all read
                  </button>
                )}
              </div>
              <div className="max-h-64 overflow-y-auto">
                {notifications.length === 0 ? (
                  <p className="p-4 text-sm text-gray-500 text-center">All caught up!</p>
                ) : (
                  notifications.map((alert) => (
                    <div
                      key={alert.id}
                      onClick={() => markAlertRead(alert.id)}
                      className="p-3 hover:bg-gray-50 dark:hover:bg-slate-700 cursor-pointer border-b border-gray-100 dark:border-slate-700 last:border-0"
                    >
                      <p className="text-sm font-medium text-gray-800 dark:text-white">{alert.title}</p>
                      <p className="text-xs text-gray-500 mt-1">{alert.message}</p>
                      <p className="text-xs text-gray-400 mt-1">{alert.time}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <div
          className="w-8 h-8 bg-blue-600 rounded-full flex items-center justify-center text-white font-bold text-sm cursor-pointer shrink-0"
          title={user?.name}
        >
          {initials}
        </div>
      </div>
    </header>
  );
}
