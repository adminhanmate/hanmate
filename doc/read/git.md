# Câu lệnh git 
## Kết nối git 
1. Đăng nhập tài khoản
```
git config --global user.name "adminhanmate" 
git config --global user.email "adminhanmate@gmail.com"
```
```
git remote set-url origin https://github.com/adminhanmate/hanmate.git
```
2. Kiểm tra 
```
git config --global --list
git remote -v
```
3. Kiểm tra trạng thái git 
- Hiện tại trạng thái git được kết nối với tài khoản chính với vai trò cộng tác viên.
4. Update lên git 
```
git add .
git commit -m "Mô tả nội dung thay đổi"
git push
```
