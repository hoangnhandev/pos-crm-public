import { createFileRoute } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useState } from "react";
import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";

import { WithlyLogo } from "@/components/common/withly-logo";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { getDemoMode, loginAdmin, loginDemo } from "@/lib/auth.functions";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Đăng nhập — Hoàng Nhân POS CRM" },
      { name: "description", content: "Đăng nhập hệ thống quản trị Hoàng Nhân POS CRM." },
    ],
  }),
  validateSearch: (search: Record<string, unknown>) => ({
    redirect: z.string().optional().catch(undefined).parse(search.redirect),
  }),
  loader: async () => await getDemoMode(),
  component: LoginPage,
});

const schema = z.object({
  username: z.string().trim().min(1, { message: "Tên đăng nhập không được để trống" }),
  password: z.string().min(8, { message: "Mật khẩu phải có ít nhất 8 ký tự" }),
  remember: z.boolean().optional(),
});

type FormValues = z.infer<typeof schema>;

function LoginPage() {
  const search = Route.useSearch();
  const { demoMode } = Route.useLoaderData();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { username: "", password: "", remember: false },
  });

  const remember = watch("remember");

  const redirectAfterLogin = () => {
    const target = search.redirect && search.redirect.startsWith("/") ? search.redirect : "/";
    window.location.assign(target);
  };

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    try {
      const res = await loginAdmin({ data: values });
      if (!res.ok) {
        if (res.error === "rate_limited") {
          const mins = Math.max(1, Math.ceil((res.retryAfter ?? 0) / 60000));
          setServerError(`Quá nhiều lần thử. Vui lòng thử lại sau ${mins} phút.`);
        } else {
          setServerError("Tên đăng nhập hoặc mật khẩu không đúng.");
        }
        return;
      }
      redirectAfterLogin();
    } catch {
      setServerError("Có lỗi xảy ra. Vui lòng thử lại.");
    }
  };

  const handleDemoLogin = async () => {
    setServerError(null);
    setDemoLoading(true);
    try {
      const res = await loginDemo({});
      if (!res.ok) {
        setServerError("Không thể đăng nhập bản demo.");
        return;
      }
      redirectAfterLogin();
    } catch {
      setServerError("Có lỗi xảy ra. Vui lòng thử lại.");
    } finally {
      setDemoLoading(false);
    }
  };

  const busy = isSubmitting || demoLoading;

  return (
    <div className="flex min-h-screen w-full flex-col items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-[400px]">
        <div className="rounded-lg border border-border bg-card p-7">
          <div className="mb-6 flex flex-col items-start">
            <WithlyLogo size="md" subtitle="CRM" />
            <h1 className="mt-5 text-xl font-semibold tracking-tight text-foreground">
              Đăng nhập hệ thống
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Quản lý bán hàng tại quầy, kho hàng và dòng tiền.
            </p>
          </div>

          {serverError && (
            <Alert variant="destructive" className="mb-4">
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
              <AlertDescription>{serverError}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="username" className="text-xs font-medium text-foreground">
                Tên đăng nhập
              </Label>
              <Input
                id="username"
                type="text"
                autoComplete="username"
                spellCheck={false}
                disabled={busy}
                aria-invalid={!!errors.username}
                placeholder="Nhập tên đăng nhập…"
                className="h-10"
                {...register("username")}
              />
              {errors.username && (
                <p className="text-xs text-destructive">{errors.username.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password" className="text-xs font-medium text-foreground">
                Mật khẩu
              </Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  disabled={busy}
                  aria-invalid={!!errors.password}
                  placeholder="Nhập mật khẩu…"
                  className="h-10 pr-10"
                  {...register("password")}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-1.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {errors.password && (
                <p className="text-xs text-destructive">{errors.password.message}</p>
              )}
            </div>

            <div className="flex items-center gap-2 pt-0.5">
              <Checkbox
                id="remember"
                checked={!!remember}
                onCheckedChange={(c) => setValue("remember", c === true)}
                disabled={busy}
              />
              <Label
                htmlFor="remember"
                className="cursor-pointer text-xs font-normal text-muted-foreground"
              >
                Ghi nhớ đăng nhập 30 ngày
              </Label>
            </div>

            <Button type="submit" disabled={busy} className="h-10 w-full font-medium">
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Đang đăng nhập…
                </>
              ) : (
                "Đăng nhập"
              )}
            </Button>

            {demoMode && (
              <div className="pt-1">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={handleDemoLogin}
                  className="h-10 w-full font-medium"
                >
                  {demoLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Đang vào bản demo…
                    </>
                  ) : (
                    "Trải nghiệm bản demo"
                  )}
                </Button>
              </div>
            )}
          </form>
        </div>

        <p className="mt-4 text-center text-xs text-muted-foreground">
          © {new Date().getFullYear()} Hoàng Nhân POS
        </p>
      </div>
    </div>
  );
}
