import { Component, Inject, OnInit } from '@angular/core';
import { ThemeService } from './todo/service/theme.service';
import { AuthService } from './todo/service/auth.service';
import { NotificationService } from './todo/notification/service/notification.service';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
})
export class AppComponent implements OnInit {
  title = 'todo.frontend';

  constructor(
    // Injecting ThemeService here ensures the dark-mode class
    // is applied to <html> before any component renders.
    private themeService: ThemeService,
    @Inject('apiUrl') private apiUrl: string,
    private authService: AuthService,
    private notificationService: NotificationService,
  ) {}

  ngOnInit(): void {
    if (this.authService.isAuthenticate()) {
      // On reload/return visits, sync the theme from the signed-in user's account.
      this.themeService.loadFromServer();
      const hubUrl = this.apiUrl.replace('/api/', '') + '/hub/notifications';
      this.notificationService.connect(hubUrl);
      this.notificationService.loadUnreadCount().subscribe();
    }
  }
}
