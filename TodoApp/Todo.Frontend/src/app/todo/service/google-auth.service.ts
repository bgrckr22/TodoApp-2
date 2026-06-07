import { Inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

// ── Put your Client ID here (or load from environment) ──────────────────────
// Steps to get it:
//  1. Go to https://console.cloud.google.com/
//  2. Create a project → APIs & Services → Credentials
//  3. Create OAuth 2.0 Client ID (Web application)
//  4. Add  http://localhost:4200  to Authorized JavaScript origins
//  5. Copy the Client ID below
// Replace with the Client ID from your NEW Google Cloud project (not the demo project)
export const GOOGLE_CLIENT_ID =
  '157036385064-f3d26vj55beg7474iup1m6505beb7rbd.apps.googleusercontent.com';

@Injectable({ providedIn: 'root' })
export class GoogleAuthService {

  private initialized = false;

  constructor(
    @Inject('apiUrl') private apiUrl: string,
    private http: HttpClient,
  ) {}

  initialize(onCredential: (credential: string) => void): void {
    if (this.initialized) return; 
    const tryInit = () => {
      const google = (window as any).google;
      if (!google?.accounts?.id) {
        setTimeout(tryInit, 300);
        return;
      }
      google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (resp: { credential: string }) => onCredential(resp.credential),
        auto_select: false,
        cancel_on_tap_outside: true,
        use_fedcm_for_prompt: false,  
      });
      this.initialized = true;
      console.log('[GoogleAuth] Initialized with client_id:', GOOGLE_CLIENT_ID);
    };
    tryInit();
  }

  /** Show the Google Sign-In popup. */
  prompt(): void {
    const google = (window as any).google;
    if (!google?.accounts?.id) {
      console.warn('[GoogleAuth] Google not loaded yet');
      return;
    }
    if (!this.initialized) {
      console.warn('[GoogleAuth] Not initialized yet — call initialize() first');
      return;
    }
    // Use renderButton (more reliable than One Tap prompt for localhost)
    const container = document.getElementById('g_id_signin_container');
    if (container) {
      google.accounts.id.renderButton(container, {
        type: 'standard', shape: 'rectangular',
        theme: 'filled_black', size: 'large',
        text: 'continue_with', width: 320,
      });
    } else {
      google.accounts.id.prompt();
    }
  }

  /** Send the Google credential to our backend and return the JWT response. */
  async loginWithCredential(credential: string): Promise<any> {
    return firstValueFrom(
      this.http.post<any>(`${this.apiUrl}Auth/GoogleLogin`, { credential })
    );
  }
}
