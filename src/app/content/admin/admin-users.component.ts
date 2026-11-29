import { DatePipe } from '@angular/common';
import { ChangeDetectorRef, Component, OnDestroy, effect, inject, viewChild } from '@angular/core';
import { FormControl, FormGroup, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';

import {
    ContribCalendar,
    MagmaBlockMessage,
    MagmaClickEnterDirective,
    MagmaContribCalendar,
    MagmaDialog,
    MagmaInput,
    MagmaInputCheckbox,
    MagmaInputElement,
    MagmaInputPassword,
    MagmaInputText,
    MagmaMessage,
    MagmaMessageType,
    MagmaMessages,
    MagmaPagination,
    MagmaSpinner,
    MagmaTable,
    MagmaTableCell,
    MagmaTableGroup,
    MagmaTableRow,
    Subscriptions,
} from '@ikilote/magma';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import { ListClassementsComponent } from './list-classements.component';

import { SortDirection, SortUserCol, StatsResultUserDate, User } from '../../interface/interface';
import { Role } from '../../services/api.moderation';
import { APIStatsService } from '../../services/api.stats.service';
import { APIUserService } from '../../services/api.user.service';
import { GlobalService } from '../../services/global.service';

@Component({
    selector: 'admin-users',
    templateUrl: './admin-users.component.html',
    styleUrls: ['./admin-users.component.scss'],

    imports: [
        FormsModule,
        ListClassementsComponent,
        ReactiveFormsModule,
        DatePipe,
        TranslocoPipe,
        MagmaPagination,
        MagmaContribCalendar,
        MagmaDialog,
        MagmaTable,
        MagmaTableGroup,
        MagmaTableRow,
        MagmaTableCell,
        MagmaSpinner,
        MagmaInput,
        MagmaInputText,
        MagmaInputPassword,
        MagmaInputCheckbox,
        MagmaInputElement,
        MagmaClickEnterDirective,
        MagmaMessage,
        MagmaBlockMessage,
    ],
})
export class AdminUsersComponent implements OnDestroy {
    private readonly userService = inject(APIUserService);
    private readonly statsService = inject(APIStatsService);
    private readonly route = inject(ActivatedRoute);
    private readonly mgMessage = inject(MagmaMessages);
    private readonly translate = inject(TranslocoService);
    private readonly global = inject(GlobalService);
    private readonly cd = inject(ChangeDetectorRef);

    private _sub = Subscriptions.instance();

    searchKey: string = '';

    loading = false;

    users: Record<number, User[]> = {};
    total?: number = 0;
    page = 0;

    sort: SortUserCol = 'dateCreate';
    direction: SortDirection = 'DESC';

    dialogListClassements = viewChild.required<MagmaDialog>('dialogListClassements');
    dialogRemoveProfile = viewChild.required<MagmaDialog>('dialogRemoveProfile');
    dialogActionsUser = viewChild.required<MagmaDialog>('dialogActionsUser');

    currentUser?: User;
    userForm?: FormGroup;
    isAdmin = false;
    showError?: string;

    calendarData: ContribCalendar = [];
    calendarMin: string = '';
    calendarMax: string = '';

    constructor() {
        this.updateTitle();
        this.loadCalendar();

        this._sub.push(
            this.route.queryParams.subscribe(params => {
                this.sort ||= params['sort'] || 'dateCreate';
                this.direction ||= params['direction'] || 'DESC';
                const page = params['page'] || 1;
                this.pageUpdate(page);
            }),
            this.translate.langChanges$.subscribe(() => {
                this.updateTitle();
            }),
        );
        this.isAdmin = this.userService.isAdmin;

        effect(() => {
            if (this.userForm?.get('banned') && this.currentUser) {
                const banner = this.userForm.get('banned')!;
                if ((this.disabledBanned() && banner.enabled) || this.currentUser.id === this.userService.user!.id) {
                    banner.disable();
                } else if (!this.disabledBanned() && banner.disabled) {
                    banner.enable();
                }
            }
        });
    }

    updateTitle() {
        this.global.setTitle('menu.admin.users', true);
    }

    ngOnDestroy(): void {
        this._sub.clear();
    }

    async loadCalendar() {
        const now = new Date();
        const oneYearAgo = new Date(now);
        oneYearAgo.setFullYear(now.getFullYear() - 1);
        this.calendarMin = oneYearAgo.toISOString().split('T')[0];
        this.calendarMax = now.toISOString().split('T')[0];

        try {
            const result = await this.statsService.getStats<StatsResultUserDate>({
                target: 'user',
                period: 'day',
            });
            this.calendarData = result.stats.map(e => ({ date: e.date, value: e.count }));
        } catch {}
        this.cd.markForCheck();
    }

    resteFilter(filterInput: HTMLInputElement) {
        this.searchKey = '';
        setTimeout(() => {
            filterInput.dispatchEvent(new InputEvent('input'));
            filterInput.focus();
        });
    }

    sortUpdate(sort: SortUserCol) {
        this.users = {};
        if (this.sort === sort) {
            this.direction = this.direction === 'DESC' ? 'ASC' : 'DESC';
        } else {
            this.sort = sort;
            this.direction = 'DESC';
        }
        this.pageUpdate(1);
    }

    pageUpdate(page: number) {
        if (!this.users[page]) {
            this.loading = true;
            this.userService
                .adminGetUsers(page, this.sort, this.direction, this.searchKey)
                .then(result => {
                    this.total = result.total;
                    this.page = page;
                    this.users[page] = result.list;
                })
                .finally(() => {
                    this.loading = false;
                    this.cd.markForCheck();
                });
        } else {
            this.page = page;
        }
    }

    submit() {
        this.users = {};
        this.sort = 'dateCreate';
        this.direction = 'DESC';
        this.pageUpdate(1);
    }

    see(user: User) {
        this.currentUser = user;
        this.dialogListClassements().open();
    }

    update(user: User): void {
        this.currentUser = user;
        this.userForm = new FormGroup({
            username: new FormControl(''),
            password: new FormControl(''),
            email: new FormControl(''),
            moderator: new FormControl(this.currentUser.roles.includes(Role.MODERATOR)),
            admin: new FormControl(this.currentUser.roles.includes(Role.ADMIN)),
            banned: new FormControl(this.currentUser.roles.includes(Role.BANNED)),
        });
        this.dialogActionsUser().open();
    }

    disabledBanned() {
        return (
            (this.isAdmin && this.userForm?.get('admin')?.value) ||
            (!this.isAdmin && this.currentUser?.roles.includes('ROLE_ADMIN'))
        );
    }

    changeStatus() {
        this.userService
            .adminUpdateUser(this.currentUser!.id, this.userForm?.value)
            .then(user => {
                Object.assign(this.currentUser!, user);
                this.mgMessage.addMessage(this.translate.translate('message.user.update.success'));
                this.changeStatusCancel();
            })
            .catch(e => {
                this.showError = this.translate.translate('error.api-code.' + e.error.errorCode);
            });
    }

    changeStatusCancel() {
        this.userForm = undefined;
        this.currentUser = undefined;
        this.dialogActionsUser().close();
    }

    removeProfile(user: User) {
        this.currentUser = user;
        this.dialogRemoveProfile().open();
    }

    valideRemoveProfile() {
        this.userService
            .adminRemoveUser(this.currentUser!.id)
            .then(_ => {
                this.currentUser!.username = '';
                this.currentUser!.roles = [];
                this.cancelRemoveProfile();
                this.mgMessage.addMessage(this.translate.translate('message.user.remove.success'));
            })
            .catch(e => {
                this.mgMessage.addMessage(e, { type: MagmaMessageType.error });
            });
    }

    cancelRemoveProfile() {
        this.currentUser = undefined;
        this.dialogRemoveProfile().close();
    }
}
