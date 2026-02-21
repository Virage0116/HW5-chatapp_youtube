import { useState } from 'react';
import Auth from './components/Auth';
import Chat from './components/Chat';
import YouTubeDownload from './components/YouTubeDownload';
import './App.css';

function App() {
  const [user, setUser] = useState(() => {
    const username = localStorage.getItem('chatapp_user');
    if (!username) return null;
    return {
      username,
      firstName: localStorage.getItem('chatapp_firstName') || '',
      lastName: localStorage.getItem('chatapp_lastName') || '',
    };
  });
  const [activeTab, setActiveTab] = useState('chat');

  const handleLogin = (username, firstName, lastName) => {
    localStorage.setItem('chatapp_user', username);
    localStorage.setItem('chatapp_firstName', firstName);
    localStorage.setItem('chatapp_lastName', lastName);
    setUser({ username, firstName, lastName });
  };

  const handleLogout = () => {
    localStorage.removeItem('chatapp_user');
    localStorage.removeItem('chatapp_firstName');
    localStorage.removeItem('chatapp_lastName');
    setUser(null);
  };

  if (user) {
    return (
      <div className="app-shell">
        <nav className="app-tabs">
          <button
            className={`app-tab${activeTab === 'chat' ? ' active' : ''}`}
            onClick={() => setActiveTab('chat')}
          >
            Chat
          </button>
          <button
            className={`app-tab${activeTab === 'youtube' ? ' active' : ''}`}
            onClick={() => setActiveTab('youtube')}
          >
            YouTube Download
          </button>
          <div className="app-tab-spacer" />
          <span className="app-tab-user">{user.firstName || user.username}</span>
          <button className="app-tab-logout" onClick={handleLogout}>Log out</button>
        </nav>
        <div className="app-content">
          {activeTab === 'chat' ? (
            <Chat
              username={user.username}
              firstName={user.firstName}
              lastName={user.lastName}
              onLogout={handleLogout}
            />
          ) : (
            <YouTubeDownload />
          )}
        </div>
      </div>
    );
  }
  return <Auth onLogin={handleLogin} />;
}

export default App;
