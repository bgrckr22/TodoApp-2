import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../service/auth.service';

@Component({
  selector: 'app-confirm-email',
  templateUrl: './confirm-email.component.html',
  styleUrls: ['./confirm-email.component.scss'],
})
export class ConfirmEmailComponent implements OnInit {
  state: 'loading' | 'success' | 'error' = 'loading';
  message = '';

  constructor(private authService: AuthService, private route: ActivatedRoute) {}

  async ngOnInit(): Promise<void> {
    const email = this.route.snapshot.queryParamMap.get('email') ?? '';
    const token = this.route.snapshot.queryParamMap.get('token') ?? '';

    if (!email || !token) {
      this.state = 'error';
      this.message = 'Geçersiz doğrulama bağlantısı.';
      return;
    }

    try {
      this.message = await this.authService.confirmEmail(email, token);
      this.state = 'success';
    } catch (err: any) {
      this.message = typeof err === 'string' ? err : 'Doğrulama başarısız.';
      this.state = 'error';
    }
  }
}
