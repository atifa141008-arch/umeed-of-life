import { googleReturn } from './lib/googleReturn'
import GoogleReturn from './mobile/GoogleReturn'
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import './mobile/dashboard.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {googleReturn.returnApp || googleReturn.expired ? <GoogleReturn /> : googleReturn.redirecting ? null : <App />}
  </React.StrictMode>,
)
