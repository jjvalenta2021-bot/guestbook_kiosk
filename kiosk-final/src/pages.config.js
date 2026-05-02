/**
 * pages.config.js - Page routing configuration
 * 
 * This file is AUTO-GENERATED. Do not add imports or modify PAGES manually.
 * Pages are auto-registered when you create files in the ./pages/ folder.
 * 
 * THE ONLY EDITABLE VALUE: mainPage
 * This controls which page is the landing page (shown when users visit the app).
 */
import AdminDashboard from './pages/AdminDashboard';
import AdminWeddingView from './pages/AdminWeddingView';
import AllEvents from './pages/AllEvents';
import BulkUpload from './pages/BulkUpload';
import ClientVideoGallery from './pages/ClientVideoGallery';
import CreateWedding from './pages/CreateWedding';
import Dashboard from './pages/Dashboard';
import FAQ from './pages/FAQ';
import GuestPortal from './pages/GuestPortal';
import GuestUpload from './pages/GuestUpload';
import Home from './pages/Home';
import KioskSplash from './pages/KioskSplash';
import PublicEventGallery from './pages/PublicEventGallery';
import TableTentCard from './pages/TableTentCard';
import WeddingManagerChat from './pages/WeddingManagerChat';
import WeddingVideoManagement from './pages/WeddingVideoManagement';
import __Layout from './Layout.jsx';


export const PAGES = {
    "AdminDashboard": AdminDashboard,
    "AdminWeddingView": AdminWeddingView,
    "AllEvents": AllEvents,
    "BulkUpload": BulkUpload,
    "ClientVideoGallery": ClientVideoGallery,
    "CreateWedding": CreateWedding,
    "Dashboard": Dashboard,
    "FAQ": FAQ,
    "GuestPortal": GuestPortal,
    "GuestUpload": GuestUpload,
    "Home": Home,
    "KioskSplash": KioskSplash,
    "PublicEventGallery": PublicEventGallery,
    "TableTentCard": TableTentCard,
    "WeddingManagerChat": WeddingManagerChat,
    "WeddingVideoManagement": WeddingVideoManagement,
}

export const pagesConfig = {
    mainPage: "Home",
    Pages: PAGES,
    Layout: __Layout,
};
