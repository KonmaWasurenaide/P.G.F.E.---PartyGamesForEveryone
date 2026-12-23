import type { Routes } from '@angular/router';
import { HostGameComponent } from './pages/host-game.component';
import { HostHomeComponent } from './pages/host-home.component';
import { HostLobbyComponent } from './pages/host-lobby.component';
import { HostResultsComponent } from './pages/host-results.component';
import { PlayerClientComponent } from './pages/player-client.component';

export const routes: Routes = [
  { path: '', component: HostHomeComponent },
  { path: 'host/lobby', component: HostLobbyComponent },
  { path: 'host/game', component: HostGameComponent },
  { path: 'host/results', component: HostResultsComponent },
  { path: 'play', component: PlayerClientComponent },
  { path: '**', redirectTo: '' },
];
