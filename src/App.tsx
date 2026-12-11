import { Route, Routes } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell'
import { RequireAdmin } from './components/layout/RequireAdmin'
import { RequireAuth } from './components/layout/RequireAuth'
import { HomePage } from './pages/HomePage'
import { LoginPage } from './pages/LoginPage'
import { BankPage } from './pages/BankPage'
import { ListeningPage } from './pages/ListeningPage'
import { ReadingPage } from './pages/ReadingPage'
import { ResultPage } from './pages/ResultPage'
import { WritingPage } from './pages/WritingPage'
import { SpeakingPage } from './pages/SpeakingPage'
import { ProfilePage } from './pages/ProfilePage'
import { PlannerPage } from './pages/PlannerPage'
import { LibraryPage } from './pages/LibraryPage'
import { AdminPage } from './pages/AdminPage'
import { NotFoundPage } from './pages/NotFoundPage'

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="bank/:subject" element={<BankPage />} />
        <Route element={<RequireAuth />}>
          <Route path="listening/:setId" element={<ListeningPage />} />
          <Route path="reading/:setId" element={<ReadingPage />} />
          <Route path="results/:attemptId" element={<ResultPage />} />
          <Route path="writing" element={<WritingPage />} />
          <Route path="speaking" element={<SpeakingPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="planner" element={<PlannerPage />} />
          <Route path="library" element={<LibraryPage />} />
        </Route>
        <Route element={<RequireAdmin />}>
          <Route path="admin" element={<AdminPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
