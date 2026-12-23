import { Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterLink, RouterOutlet],
  template: `
    <header class="topbar flex items-center">
      <a class="brand" routerLink="/">PartyBox</a>
      <span class="brand-note">Játék együtt, egy szobában</span>
    </header>
    <main class="page-shell">
      <router-outlet />
    </main>
  `,
})
export class AppComponent {}
