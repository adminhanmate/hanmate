# Tao 3 lop: nen da va (bg), mi mat nham (lid), ban do (map: R=vi tri trong mat, G=vung mi, B=nhan vat)
import numpy as np, cv2
# moi mat: goc trai, goc phai, dinh mi tren, day mi duoi (pixel anh 1536x1451)
EYES = {
 'wang-lin': [((682,707),(797,744),(724,695),(750,739)), ((945,774),(1054,765),(996,744),(1006,785))],
 'li-muwan': [((694,686),(826,719),(752,665),(762,713)), ((968,733),(1080,718),(1028,692),(1018,746))],
}
H, W = 1451, 1536
BAND = {'wang-lin': 13, 'li-muwan': 29}  # do cao hang mi tren
for name, eyes in EYES.items():
    img = cv2.imread(f'expressions-3d/{name}-idle.jpg')
    fg = cv2.imread(f'rig/{name}-matte.png', 0) / 255.0
    hole = cv2.resize((fg > 0.08).astype(np.uint8) * 255, (384, 363))
    hole = cv2.dilate(hole, np.ones((5, 5), np.uint8))
    fill = cv2.inpaint(cv2.resize(img, (384, 363), interpolation=cv2.INTER_AREA), hole, 6, cv2.INPAINT_TELEA)
    fill = cv2.resize(cv2.GaussianBlur(fill, (0, 0), 3), (W, H))
    k = cv2.GaussianBlur(cv2.resize(hole, (W, H)), (0, 0), 3)[..., None] / 255.0
    cv2.imwrite(f'rig/{name}-bg.jpg', (img * (1 - k) + fill * k).astype(np.uint8), [1, 85])

    lid = img.astype(np.float32)
    tmap, cover = np.zeros((H, W), np.float32), np.zeros((H, W), np.float32)
    lum = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32)
    lash, height, band = np.zeros((H, W)), np.zeros((H, W)), BAND[name]
    tmap += 0.5
    for a, b, top, bot in eyes:
        xs = np.arange(a[0], b[0] + 1)
        def curve(mid):  # parabol qua 2 goc va diem giua
            return np.polyval(np.polyfit([a[0], mid[0], b[0]], [a[1], mid[1], b[1]], 2), xs)
        margin, lo = curve(top), curve(bot) + 4
        up = margin - band
        def skin(x, y, step):  # tim mau da sang gan nhat, bo qua long mi
            samples = img[np.clip(y + step * np.arange(0, 14), 0, H - 1).astype(int), x].astype(np.float32)
            order = np.argsort(samples.sum(1))
            return samples[order[len(order) // 2:]].mean(0)
        cu = cv2.GaussianBlur(np.array([skin(x, int(u) - 2, -1) for x, u in zip(xs, up)])[None], (0, 0), 9)[0]
        cl = cv2.GaussianBlur(np.array([skin(x, int(l) + 5, 1) for x, l in zip(xs, lo)])[None], (0, 0), 9)[0]
        for i, x in enumerate(xs):
            y0, y1 = int(up[i]) - 3, int(lo[i]) + 4
            t = np.clip((np.arange(y0, y1) - up[i]) / max(lo[i] - up[i], 1), 0, 1)
            shade = 1 + 0.07 * np.sin(np.pi * t) - 0.12 * np.exp(-((t - 0.12) / 0.09) ** 2)
            lid[y0:y1, x] = (cu[i] + (cl[i] - cu[i]) * t[:, None]) * shade[:, None]
            h = max(lo[i] - margin[i], 8)
            yy = np.arange(y0 - 40, y1 + 40)
            tmap[yy, x] = np.clip((yy - margin[i]) / h * 0.5 + 0.5, 0, 1)
            height[yy, x] = h
            ly = np.arange(int(up[i]) - 4, int(margin[i]) + 2)
            lash[ly, x] = np.clip((98 - lum[ly, x]) / 55, 0, 1) * min(1, max(0, (x - a[0]) / 8), max(0, (b[0] - x) / 8))
            edge = min(1, (x - a[0]) / 12, (b[0] - x) / 12)
            cover[y0:y1, x] = max(edge, 0)
    noise = cv2.GaussianBlur(np.random.default_rng(1).normal(0, 5, (H, W)).astype(np.float32), (0, 0), 0.8)
    cover = cv2.GaussianBlur(cover, (0, 0), 2.2)
    lid = np.where(cover[..., None] > 0, lid + noise[..., None], lid)
    cv2.imwrite(f'rig/{name}-lid.jpg', np.clip(lid, 0, 255).astype(np.uint8), [1, 88])
    height = cv2.dilate(height.astype(np.float32), np.ones((1, 9), np.uint8))
    cv2.imwrite(f'rig/{name}-lash.png', (np.dstack([np.zeros((H, W)), height / 100, lash]) * 255).astype(np.uint8))
    alpha = np.clip(fg * 1.15, 0, 1)
    cv2.imwrite(f'rig/{name}-map.png', cv2.resize((np.dstack([alpha, cover, tmap]) * 255).astype(np.uint8), (768, 726), interpolation=cv2.INTER_AREA))
