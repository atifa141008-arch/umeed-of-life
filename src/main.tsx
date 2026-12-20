import { googleReturn } from './lib/googleReturn'
import GoogleReturn from './mobile/GoogleReturn'
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {googleReturn.appCode ? <GoogleReturn code={googleReturn.appCode} /> : googleReturn.redirecting ? null : <App />}
  </React.StrictMode>,
)
