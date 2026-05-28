import { Component } from '@angular/core';
import { ThemeService } from './todo/service/theme.service';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
})
export class AppComponent {
  title = 'todo.frontend';

  constructor(themeService: ThemeService) {
    // Injecting ThemeService here ensures the dark-mode class
    // is applied to <html> before any component renders.
  }
}
