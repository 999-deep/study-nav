# -*- coding: utf-8 -*-
"""终检：对 20 道抽样题的答案做独立数学验算"""
import sys, io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
import sympy as sp

x, h, t, y = sp.symbols('x h t y')
ok, bad = [], []

def check(pid, desc, cond):
    (ok if cond else bad).append((pid, desc))
    print(('PASS' if cond else 'FAIL'), pid, '--', desc)

# 1. 1.1-基础-20
r = sp.limit((2*x - 1/x**2)/x, x, sp.oo)
check('1.1-基础-20', f'limit={r} (JSON: 2)', sp.simplify(r - 2) == 0)

# 2. 1.2-强化-9
r = sp.limit((sp.sin(sp.tan(x)) - sp.tan(sp.tan(x)))/x**3, x, 0)
check('1.2-强化-9', f'limit={r} (JSON: -1/2)', sp.simplify(r - sp.Rational(-1,2)) == 0)

# 3. 1.3-真题-1992
r = sp.limit((1 - sp.sqrt(1-x**2))/(sp.exp(x) - sp.cos(x)), x, 0)
check('1.3-真题-1992', f'limit={r} (JSON: 0)', sp.simplify(r) == 0)

# 4. 1.4-基础-24
r = sp.limit((x + sp.exp(x))**(1/x), x, 0)
check('1.4-基础-24', f'limit={r} (JSON: e^2)', sp.simplify(r - sp.E**2) == 0)

# 5. 1.5-真题-1992
r = sp.limit(((3+x)/(6+x))**((x-1)/2), x, sp.oo)
check('1.5-真题-1992', f'limit={r} (JSON: e^{-3/2})', sp.simplify(r - sp.E**sp.Rational(-3,2)) == 0)

# 6. 1.6-强化-2: f = (|x|^x - 1)/(x(1+x)ln|x|), 可去间断点个数 (JSON: C=2)
f = (sp.exp(x*sp.log(sp.Abs(x))) - 1)/(x*(1+x)*sp.log(sp.Abs(x)))
lm1 = sp.limit(f, x, -1, '+'); l0 = sp.limit(f, x, 0, '+'); l1 = sp.limit(f, x, 1, '+')
removable = sum(1 for L in (lm1, l0, l1) if L.is_finite)
check('1.6-强化-2', f'lim(-1+)={lm1}, lim(0+)={l0}, lim(1+)={l1} -> removable={removable} (JSON: (C) 2)', removable == 2)

# 7. 1.7-基础-1: y=x sin(1/x), x>0: lim x->0+ =0(非垂直), lim x->oo =1(水平) (JSON: A)
r0 = sp.limit(x*sp.sin(1/x), x, 0, '+')
ri = sp.limit(x*sp.sin(1/x), x, sp.oo)
check('1.7-基础-1', f'lim0+={r0}, limoo={ri} -> 仅有水平渐近线 y=1 (JSON: (A))', r0 == 0 and sp.simplify(ri-1) == 0)

# 8. 1.1-强化-7
r = sp.limit((sp.sqrt(x)+x**sp.Rational(1,3)+x**sp.Rational(1,4))/sp.sqrt(2*x+1), x, sp.oo)
check('1.1-强化-7', f'limit={r} (JSON: sqrt2/2)', sp.simplify(r - sp.sqrt(2)/2) == 0)

# 9. 1.2-真题-1994-2
r = sp.limit((1/sp.tan(x))*(1/sp.sin(x) - 1/x), x, 0)
check('1.2-真题-1994-2', f'limit={r} (JSON: 1/6)', sp.simplify(r - sp.Rational(1,6)) == 0)

# 10. 2.1-基础-3: f'(1) = 1 + pi/4
f = x + (x-1)*sp.asin(sp.sqrt(x/(x+1)))
df1 = sp.diff(f, x).subs(x, 1)
check('2.1-基础-3', f"f'(1)={df1} (JSON: 1+pi/4)", sp.simplify(df1 - (1 + sp.pi/4)) == 0)

# 11. 2.2-强化-7: 用测试函数 f=u^3 验证 -> 6u = f''(x)
u = sp.Symbol('u')
ftest = lambda z: z**3
expr = sp.limit((ftest(x+2*h) - 2*ftest(x+h) + ftest(x))/h**2, h, 0)
check('2.2-强化-7', f'test f=u^3 gives {sp.simplify(expr)} = f\'\'(x)=6x (JSON: f\'\'(x))', sp.simplify(expr - 6*x) == 0)

# 12. 2.3-真题-1987
yexpr = sp.log((sp.sqrt(1+x**2)-1)/(sp.sqrt(1+x**2)+1))
dy = sp.simplify(sp.diff(yexpr, x))
check('2.3-真题-1987', f"y'={dy} (JSON: 2/(x*sqrt(1+x^2)))", sp.simplify(dy - 2/(x*sp.sqrt(1+x**2))) == 0)

# 13. 2.4-基础-9: 隐函数 x - y + 1/2 sin y = 0
yp = sp.symbols('yp', real=True)
# y' = dy/dx = 1/(1 - cos(y)/2); 验证 y'' 表达式
yv = sp.symbols('yv', real=True)
yp_expr = 1/(1 - sp.Rational(1,2)*sp.cos(yv))
ypp_expr = sp.diff(1/(1 - sp.Rational(1,2)*sp.cos(yv)) * sp.Rational(1,1), yv) * yp_expr  # d/dx = d/dy * y'
ypp_expr = sp.simplify(ypp_expr)
target = 4*sp.sin(yv)/(sp.cos(yv)-2)**3
check('2.4-基础-9', f"y''={ypp_expr} vs JSON 4sin y/(cos y-2)^3: diff={sp.simplify(ypp_expr-target)}",
      sp.simplify(ypp_expr - target) == 0)

# 14. 2.5-强化-6: x=arcsin(t/sqrt(1+t^2)), y=arccos(1/sqrt(1+t^2)), t>0 -> y'=1
xt = sp.asin(t/sp.sqrt(1+t**2)); yt = sp.acos(1/sp.sqrt(1+t**2))
dydx = sp.simplify(sp.diff(yt, t)/sp.diff(xt, t))
check('2.5-强化-6', f'dy/dx={dydx} (JSON: 1)', sp.simplify(dydx.subs(t, 2) - 1) == 0)

# 15. 2.6-强化-4: 分段导数
fp = 2*x*sp.sin(1/x) - sp.cos(1/x)                      # x>0 分支
fn = sp.simplify(sp.diff((1-sp.cos(x**2))/x, x))         # x<0 分支
fn_target = 2*sp.sin(x**2) - (1-sp.cos(x**2))/x**2
# f'(0): 右 = lim x sin(1/x) = 0; 左 = lim (1-cos x^2)/x^2 = 0
r0p = sp.limit(x**2*sp.sin(1/x)/x, x, 0, '+')
l0n = sp.limit((1-sp.cos(x**2))/x**2, x, 0, '-')
check('2.6-强化-4', f"x>0分支与JSON一致; x<0分支diff={sp.simplify(fn-fn_target)}; f'(0+)={r0p}, f'(0-)={l0n}",
      sp.simplify(fn - fn_target) == 0 and r0p == 0 and l0n == 0)
# 连续性: lim x->0- f' = 0 存在, lim x->0+ f' 不存在 -> 不连续
lcont = sp.limit(2*x*sp.sin(1/x) - sp.cos(1/x), x, 0, '+')
check('2.6-强化-4-连续性', f'lim x->0+ f\'(x) 存在? {lcont} (JSON: 不连续)', lcont is sp.nan or not lcont.is_finite)

# 16. 3.1-强化-30
F = sp.tan(x)/2
check('3.1-强化-30', f'd/dx(1/2 tan x) - 1/(1+cos2x) = {sp.simplify(sp.diff(F,x) - 1/(1+sp.cos(2*x)))} (JSON: 1/2 tan x + C)',
      sp.simplify(sp.diff(F, x) - 1/(1+sp.cos(2*x))) == 0)

# 17. 3.2-基础-30
F = sp.sin(1+x**2)/2
check('3.2-基础-30', f'diff check = {sp.simplify(sp.diff(F,x) - x*sp.cos(1+x**2))} (JSON: 1/2 sin(1+x^2)+C)',
      sp.simplify(sp.diff(F, x) - x*sp.cos(1+x**2)) == 0)

# 18. 3.3-真题-2001
F = -sp.Rational(1,2)*(sp.atan(sp.exp(x))*sp.exp(-2*x) + sp.exp(-x) + sp.atan(sp.exp(x)))
integrand = sp.atan(sp.exp(x))*sp.exp(-2*x)
check('3.3-真题-2001', f'diff check = {sp.simplify(sp.diff(F,x) - integrand)} (JSON 答案求导还原被积函数)',
      sp.simplify(sp.diff(F, x) - integrand) == 0)

# 19. 3.4-强化-5
F = -sp.Rational(3,2)*((x+1)/(x-1))**sp.Rational(1,3)
integrand = 1/((x+1)**2*(x-1)**4)**sp.Rational(1,3)
diffval = sp.simplify(sp.diff(F, x) - integrand)
check('3.4-强化-5', f'diff check = {diffval} (数值验证备用)', diffval == 0)
if diffval != 0:
    xv = 3.7
    num = float(sp.diff(F, x).subs(x, xv) - integrand.subs(x, xv))
    print(f'   numeric residual at x={xv}: {num}')

# 20. 3.5-基础-8
F = sp.acos(x)*(sp.Rational(1,3)*(1-x**2)**sp.Rational(3,2) - sp.sqrt(1-x**2)) - sp.Rational(2,3)*x - x**3/9
integrand = x**3*sp.acos(x)/sp.sqrt(1-x**2)
d = sp.simplify(sp.diff(F, x) - integrand)
print('   3.5 simplify diff =', d)
check('3.5-基础-8', 'diff check symbolic', d == 0)
if d != 0:
    xv = 0.3
    num = float(sp.diff(F, x).subs(x, xv) - integrand.subs(x, xv))
    print(f'   numeric residual at x={xv}: {num}')
    check('3.5-基础-8(数值)', f'residual={num}', abs(num) < 1e-9)

print()
print(f'TOTAL: {len(ok)} pass, {len(bad)} fail')
for pid, desc in bad:
    print('FAIL:', pid, desc)
