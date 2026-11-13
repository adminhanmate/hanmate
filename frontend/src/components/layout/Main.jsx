import './Main.css';

/**
 * Layout <main> dùng chung.
 * Trang nào cần cấu trúc riêng chỉ cần truyền className.
 */
export default function Main({ children, className = '', ...props }) {
  return (
    <main className={`app-main ${className}`.trim()} {...props}>
      {children}
    </main>
  );
}
