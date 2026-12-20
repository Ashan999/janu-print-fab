import { useEffect, useRef, useState } from 'react'
import {
  ShoppingBag, LogOut, User, UserRound, ShieldCheck, Palette, Shirt, ClipboardList, ChevronDown, Snowflake,
} from 'lucide-react'
import { useCart } from '../context/CartContext'
import { useLang } from '../i18n/LanguageContext'
import LanguageSwitcher from './LanguageSwitcher'

export default function Navbar({
  activeTab,
  setActiveTab,
  user,
  isAdmin = false,
  onOpenAuth,
  onLogout,
  onOpenCart,
}) {
  const { totalItems } = useCart()
  const { t } = useLang()
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const menuRef = useRef(null)

  useEffect(() => {
    const handlePointerDown = (event) => {
      if (!menuRef.current?.contains(event.target)) setUserMenuOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [])

  const changeTab = (tab) => {
    setActiveTab(tab)
    setUserMenuOpen(false)
  }

  const tabClass = (tab) =>
    `px-3.5 py-2 rounded-lg text-sm font-medium transition focus-visible:ring-2 ring-indigo-500 ${
      activeTab === tab ? 'bg-gray-100 text-black' : 'text-gray-600 hover:text-black'
    }`

  const mobileClass = (tab) =>
    `relative flex min-h-11 flex-col items-center justify-center gap-1 px-2 text-xs font-medium focus-visible:ring-2 ring-indigo-500 ${
      activeTab === tab ? 'rounded-2xl bg-red-700 px-4 text-white shadow-sm' : 'text-gray-700'
    }`

  return (
    <>
      <header className="site-header sticky top-0 z-40 border-b border-gray-200 bg-white/95 backdrop-blur">
      <div className="holiday-led-string" aria-hidden="true">
        {[-0.2, -1.7, -0.8, -2.3, -1.1, -0.4, -2.6, -1.5, -0.6, -2.1, -1.3, -0.1, -2.4, -0.9, -1.9, -0.5, -2.8, -1.2].map((delay, index) => (
          <span
            key={index}
            className="holiday-led"
            style={{ left: `${(index / 17) * 100}%`, animationDelay: `${delay}s` }}
          />
        ))}
      </div>
      <div className="mx-auto flex min-h-12 max-w-6xl items-center justify-between gap-1 px-2 sm:gap-2 sm:px-4 md:min-h-14">
        <button
          onClick={() => changeTab('gallery')}
          className="flex min-w-max shrink-0 items-center gap-1 whitespace-nowrap text-[15px] font-bold tracking-tight text-gray-900 focus-visible:ring-2 ring-indigo-500 sm:gap-2 sm:text-lg"
        >
          <Snowflake className="h-4 w-4 shrink-0 text-emerald-700 sm:h-5 sm:w-5" aria-hidden="true" />
          <span className="whitespace-nowrap text-[#14532d]">
            Janu Print <span className="text-[#a16207]">| Fab</span>
          </span>
        </button>

        <nav className="hidden md:flex items-center gap-1">
          <button onClick={() => changeTab('gallery')} className={tabClass('gallery')}>
            {t('nav.gallery')}
          </button>
          {!isAdmin && (
            <>
              <button onClick={() => changeTab('custom')} className={tabClass('custom')}>
                {t('nav.custom')}
              </button>
              <button onClick={() => changeTab('orders')} className={tabClass('orders')}>
                {t('nav.orders')}
              </button>
              {user && <button onClick={() => changeTab('account')} className={tabClass('account')}>Account</button>}
            </>
          )}
          {isAdmin && (
            <button
              onClick={() => changeTab('admin')}
              className={`px-3.5 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5 transition focus-visible:ring-2 ring-indigo-500 ${
                activeTab === 'admin'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
              }`}
            >
              <ShieldCheck className="w-4 h-4" /> Admin Panel
            </button>
          )}
        </nav>

        <div className="flex shrink-0 items-center gap-0.5 sm:gap-2">
          <LanguageSwitcher />
          {!isAdmin && (
            <button
              onClick={onOpenCart}
              className="relative min-h-11 min-w-11 p-2.5 rounded-xl hover:bg-gray-100 text-gray-800 transition focus-visible:ring-2 ring-indigo-500"
              aria-label={t('nav.openCart')}
            >
              <ShoppingBag className="w-5 h-5" />
              {totalItems > 0 && (
                <span className="absolute -top-0.5 -right-0.5 bg-black text-white text-xs font-bold min-w-5 h-5 px-1 rounded-full flex items-center justify-center">
                  {totalItems}
                </span>
              )}
            </button>
          )}

          {user ? (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setUserMenuOpen((open) => !open)}
                aria-label={t('nav.account')}
                aria-expanded={userMenuOpen}
                className="min-h-11 flex items-center gap-1 rounded-full p-1 hover:bg-gray-100 focus-visible:ring-2 ring-indigo-500"
              >
                <span className="w-9 h-9 rounded-full bg-gray-900 text-white flex items-center justify-center font-bold">
                  {(user.email?.[0] || 'U').toUpperCase()}
                </span>
                <ChevronDown className="hidden sm:block w-4 h-4 text-gray-500" />
              </button>
              {userMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-60 max-w-[calc(100vw-2rem)] rounded-xl border border-gray-200 bg-white p-2 shadow-xl">
                  <p className="truncate px-3 py-2 text-sm text-gray-600">{user.email}</p>
                  {!isAdmin && (
                    <button
                      type="button"
                      onClick={() => changeTab('account')}
                      className="w-full min-h-11 rounded-lg px-3 text-left text-sm hover:bg-gray-100 focus-visible:ring-2 ring-indigo-500"
                    >
                      Account details
                    </button>
                  )}
                  {!isAdmin && (
                    <button
                      type="button"
                      onClick={() => changeTab('orders')}
                      className="w-full min-h-11 rounded-lg px-3 text-left text-sm hover:bg-gray-100 focus-visible:ring-2 ring-indigo-500"
                    >
                      {t('nav.orders')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false)
                      onLogout()
                    }}
                    className="w-full min-h-11 flex items-center gap-2 rounded-lg px-3 text-left text-sm text-gray-700 hover:bg-gray-100 focus-visible:ring-2 ring-indigo-500"
                  >
                    <LogOut className="w-4 h-4" /> {t('nav.logout')}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              onClick={onOpenAuth}
              aria-label={t('nav.login')}
              className="min-h-11 min-w-11 flex items-center justify-center gap-1.5 bg-black text-white text-sm font-medium px-2 sm:px-4 rounded-xl hover:bg-gray-800 transition focus-visible:ring-2 ring-indigo-500"
            >
              <User className="w-4 h-4" /> <span className="hidden sm:inline">{t('nav.login')}</span>
            </button>
          )}
        </div>
      </div>
      </header>

      <nav className="holiday-bottom-nav fixed bottom-0 left-0 right-0 z-40 flex justify-around border-t bg-white px-1 pb-[env(safe-area-inset-bottom)] pt-1.5 md:hidden">
        <button onClick={() => changeTab('gallery')} className={mobileClass('gallery')}>
          <Shirt className="w-5 h-5" />
          {t('nav.gallery')}
        </button>
        {!isAdmin && (
          <>
            <button onClick={() => changeTab('custom')} className={mobileClass('custom')}>
              <Palette className="w-5 h-5" />
              {t('nav.custom')}
            </button>
            <button onClick={() => changeTab('orders')} className={mobileClass('orders')}>
              <ClipboardList className="w-5 h-5" />
              {t('nav.orders')}
            </button>
            {user && <button onClick={() => changeTab('account')} className={mobileClass('account')}>
              <UserRound className="w-5 h-5" />
              Account
            </button>}
          </>
        )}
        {isAdmin && (
          <button onClick={() => changeTab('admin')} className={mobileClass('admin')}>
            <ShieldCheck className="w-5 h-5" />
            Admin
          </button>
        )}
      </nav>
    </>
  )
}
