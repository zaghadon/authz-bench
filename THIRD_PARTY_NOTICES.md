# Third-party notices

`apps/laravel-eloquent` started from [Laravel's starter project](https://github.com/laravel/laravel). These files are copied from it unchanged:

- `artisan`, `bootstrap/providers.php`, `public/index.php` and `public/robots.txt`
- everything in `config/`
- `app/Http/Controllers/Controller.php` and `app/Providers/AppServiceProvider.php`
- the `.gitignore` files in `bootstrap/cache/`, `database/` and `storage/`

Parts of `app/Models/User.php`, `bootstrap/app.php`, `composer.json`, `.env.example`, `.gitignore`, `routes/` and `database/seeders/DatabaseSeeder.php` also come from it. The `personal_access_tokens` migration comes from [Laravel Sanctum](https://github.com/laravel/sanctum). Both are under this license:

> The MIT License (MIT)
>
> Copyright (c) Taylor Otwell
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in
> all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
> THE SOFTWARE.

The other packages the apps use are not in this repository. Their package managers download them, each under its own license.
