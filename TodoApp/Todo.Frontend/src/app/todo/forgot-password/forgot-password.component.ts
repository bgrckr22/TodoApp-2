import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../service/auth.service';

@Component({
  selector: 'app-forgot-password',
  templateUrl: './forgot-password.component.html',
  styleUrls: ['./forgot-password.component.scss'],
})
export class ForgotPasswordComponent {
  email = '';
  loading = false;
  error = '';
  resetToken = '';
  submitted = false;

  constructor(private authService: AuthService, private router: Router) {}

  async submit(): Promise<void> {
    this.error = '';
    const e = this.email.trim().toLowerCase();
    if (!e || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) {
      this.error = 'Geçerli bir e-posta adresi girin.';
      return;
    }
    this.loading = true;
    try {
      const token = await this.authService.forgotPassword(e);
      this.resetToken = token;
      this.submitted = true;
    } catch (err: any) {
      this.error = typeof err === 'string' ? err : 'İstek gönderilemedi.';
    } finally {
      this.loading = false;
    }
  }

  goToReset(): void {
    this.router.navigate(['/reset-password'], {
      queryParams: { email: this.email.trim().toLowerCase(), token: this.resetToken },
    });
  }
}
